import type {
  CategoryExpenseStat,
  Expense,
  ExpenseSplit,
  PaginatedExpenses,
  ResolvedDefaultSplit,
  TenantBalance,
} from "@foyer/types";
import { NotFoundError, ValidationError } from "../errors/app.errors.js";
import { applySettlements } from "../lib/apply-settlements.js";
import { buildCategoryExpenseStats } from "../lib/expense-stats.js";
import { decimalToNumber } from "../lib/decimal.js";
import { toExpenseDto, toExpenseSplitDto, toHouseholdDto } from "../lib/mappers.js";
import { getPeriodStart } from "../lib/period-start.js";
import { redistributeSplitsToItems } from "../lib/redistribute-splits.js";
import {
  assertPercentagesSumTo100,
  calculateSplitAmounts,
  computeTenantBalances,
} from "../lib/split-calculator.js";
import {
  categoryRepository,
  type CategoryRepository,
} from "../repositories/category.repository.js";
import {
  expenseSplitRepository,
  type ExpenseSplitRepository,
} from "../repositories/expense-split.repository.js";
import {
  expenseRepository,
  type ExpenseRepository,
} from "../repositories/expense.repository.js";
import {
  householdRepository,
  type HouseholdRepository,
} from "../repositories/household.repository.js";
import {
  settlementRepository,
  type SettlementRepository,
} from "../repositories/settlement.repository.js";
import {
  tenantRepository,
  type TenantRepository,
} from "../repositories/tenant.repository.js";
import type { AssignSplitsInput } from "../validators/expense-split.validator.js";
import {
  buildExpenseListWhere,
  type ParticipantScope,
} from "../repositories/expense-list-filters.js";
import type {
  CreateExpenseInput,
  ListExpensesQuery,
  UpdateExpenseInput,
} from "../validators/expense.validator.js";
import {
  defaultSplitService,
  type DefaultSplitService,
} from "./default-split.service.js";
import type { Expense as PrismaExpense } from "@prisma/client";

export class ExpenseService {
  constructor(
    private readonly expenses: ExpenseRepository = expenseRepository,
    private readonly splits: ExpenseSplitRepository = expenseSplitRepository,
    private readonly households: HouseholdRepository = householdRepository,
    private readonly tenants: TenantRepository = tenantRepository,
    private readonly categories: CategoryRepository = categoryRepository,
    private readonly defaultSplits: DefaultSplitService = defaultSplitService,
    private readonly settlements: SettlementRepository = settlementRepository,
  ) {}

  async listByHousehold(query: ListExpensesQuery): Promise<PaginatedExpenses> {
    const { householdId, page, limit, month, categoryId, search, participantScope } = query;
    await this.assertHouseholdExists(householdId);

    const householdTenantIds =
      participantScope === "shared" || participantScope === "personal"
        ? (await this.tenants.findAllByHousehold(householdId)).map((tenant) => tenant.id)
        : [];

    const where = buildExpenseListWhere({
      householdId,
      ...(month !== undefined && { month }),
      ...(categoryId !== undefined && { categoryId }),
      ...(search !== undefined && { search }),
      participantScope,
      ...(householdTenantIds.length > 0 && { householdTenantIds }),
    });

    const total = await this.expenses.countByWhere(where);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const skip = (page - 1) * limit;
    const items = await this.expenses.findPageByWhere(where, { skip, take: limit });

    return {
      data: items.map(toExpenseDto),
      total,
      page,
      totalPages,
    };
  }

  async getById(id: string): Promise<Expense> {
    const expense = await this.expenses.findById(id);
    if (!expense) {
      throw new NotFoundError("Expense not found");
    }
    return toExpenseDto(expense);
  }

  async create(
    input: CreateExpenseInput & { recurringExpenseId?: string },
  ): Promise<Expense> {
    await this.assertHouseholdExists(input.householdId);
    await this.assertCategoryInHousehold(input.categoryId, input.householdId);
    await this.assertTenantInHousehold(
      input.paidByTenantId,
      input.householdId,
      "Payer tenant not found in this household",
    );
    await this.assertSharesInHousehold(input, input.householdId);

    const expense = await this.expenses.create({
      amount: input.amount,
      description: input.description,
      categoryId: input.categoryId,
      paidByTenantId: input.paidByTenantId,
      householdId: input.householdId,
      date: new Date(`${input.date}T00:00:00.000Z`),
      splitMode: "default",
      ...(input.recurringExpenseId !== undefined && {
        recurringExpenseId: input.recurringExpenseId,
      }),
    });

    await this.applyParticipantSplits(expense, input);
    const saved = await this.expenses.findById(expense.id);
    return toExpenseDto(saved ?? expense);
  }

  async update(id: string, input: UpdateExpenseInput): Promise<Expense> {
    const existing = await this.expenses.findById(id);
    if (!existing) {
      throw new NotFoundError("Expense not found");
    }

    await this.assertCategoryInHousehold(input.categoryId, existing.householdId);
    await this.assertTenantInHousehold(
      input.paidByTenantId,
      existing.householdId,
      "Payer tenant not found in this household",
    );
    await this.assertSharesInHousehold(input, existing.householdId);

    const expense = await this.expenses.updateById(id, {
      amount: input.amount,
      description: input.description,
      categoryId: input.categoryId,
      paidByTenantId: input.paidByTenantId,
      date: new Date(`${input.date}T00:00:00.000Z`),
    });

    await this.applyParticipantSplits(expense, {
      ...input,
      householdId: existing.householdId,
    });

    const saved = await this.expenses.findById(id);
    return toExpenseDto(saved ?? expense);
  }

  async delete(id: string): Promise<Expense> {
    const expense = await this.expenses.deleteById(id);
    return toExpenseDto(expense);
  }

  async assignSplits(
    expenseId: string,
    input: AssignSplitsInput,
  ): Promise<ExpenseSplit[]> {
    const expense = await this.expenses.findById(expenseId);
    if (!expense) {
      throw new NotFoundError("Expense not found");
    }

    const percentages = input.splits.map((split) => split.percentage);
    assertPercentagesSumTo100(percentages);

    for (const split of input.splits) {
      await this.assertTenantInHousehold(
        split.tenantId,
        expense.householdId,
        "Split tenant not found in this household",
      );
    }

    const replaced = await this.applyPercentagesToExpense(expense, input.splits);
    await this.expenses.updateSplitMode(expenseId, "custom");

    return replaced;
  }

  async resetSplitsToDefault(expenseId: string): Promise<ExpenseSplit[]> {
    const expense = await this.expenses.findById(expenseId);
    if (!expense) {
      throw new NotFoundError("Expense not found");
    }

    const resolved = await this.defaultSplits.resolveForExpense(
      expense.householdId,
      expense.categoryId,
      expense.createdAt,
    );

    if (resolved.length === 0) {
      throw new ValidationError(
        "No default split rules configured for this expense category",
      );
    }

    await this.splits.replaceForExpense(expenseId, []);
    const updated = await this.expenses.updateSplitMode(expenseId, "default");

    return this.getSplitsForExpense(updated);
  }

  async getSplits(expenseId: string): Promise<ExpenseSplit[]> {
    const expense = await this.expenses.findById(expenseId);
    if (!expense) {
      throw new NotFoundError("Expense not found");
    }
    return this.getSplitsForExpense(expense);
  }

  async getBalances(
    householdId: string,
    options?: { period?: "all" | "current"; includeArchived?: boolean },
  ): Promise<TenantBalance[]> {
    const household = await this.households.findById(householdId);
    if (!household) {
      throw new NotFoundError("Household not found");
    }

    const householdDto = toHouseholdDto(household);
    const period = options?.period ?? "all";
    const includeArchived = options?.includeArchived ?? true;

    let dateFrom: Date | undefined;
    if (period === "current" && householdDto.settlementPeriod !== "none") {
      const since = getPeriodStart(householdDto.settlementPeriod);
      if (since !== null) {
        dateFrom = since;
      }
    }

    const tenants = await this.tenants.findAllByHousehold(householdId, {
      includeArchived,
    });
    const tenantNameById = new Map(tenants.map((tenant) => [tenant.id, tenant.name]));

    const expensesWithSplits = await this.expenses.findAllByHouseholdWithSplits(
      householdId,
      dateFrom !== undefined ? { dateFrom } : undefined,
    );

    const expenses = expensesWithSplits.map((expense) => ({
      paidByTenantId: expense.paidByTenantId,
      amount: decimalToNumber(expense.amount),
    }));

    const splitInputs = (
      await Promise.all(
        expensesWithSplits.map(async (expense) => {
          const expenseSplits = await this.getSplitsForExpense(expense);
          return expenseSplits.map((split) => ({
            tenantId: split.tenantId,
            paidByTenantId: expense.paidByTenantId,
            amount: split.amount,
          }));
        }),
      )
    ).flat();

    const expenseBalances = computeTenantBalances(
      tenants.map((tenant) => ({ id: tenant.id })),
      expenses,
      splitInputs,
    ).map((row) => ({
      ...row,
      tenantName: tenantNameById.get(row.tenantId) ?? row.tenantId,
    }));

    const settlementRecords = await this.settlements.findAllByHousehold(
      householdId,
      dateFrom !== undefined ? { dateFrom } : undefined,
    );

    const settlementInputs = settlementRecords.map((settlement) => ({
      fromTenantId: settlement.fromTenantId,
      toTenantId: settlement.toTenantId,
      amount: decimalToNumber(settlement.amount),
    }));

    return applySettlements(expenseBalances, settlementInputs);
  }

  async getTenantOwedTotalsForMonth(
    householdId: string,
    month: string,
    participantScope: ParticipantScope = "all",
  ): Promise<Map<string, number>> {
    const householdTenantIds =
      participantScope === "shared" || participantScope === "personal"
        ? (await this.tenants.findAllByHousehold(householdId)).map((tenant) => tenant.id)
        : [];

    const where = buildExpenseListWhere({
      householdId,
      month,
      participantScope,
      ...(householdTenantIds.length > 0 && { householdTenantIds }),
    });

    const expensesWithSplits = await this.expenses.findAllByWhereWithSplits(where);

    const owedByTenant = new Map<string, number>();

    const splitResults = await Promise.all(
      expensesWithSplits.map((expense) => this.getSplitsForExpense(expense)),
    );

    for (const expenseSplits of splitResults) {
      for (const split of expenseSplits) {
        const current = owedByTenant.get(split.tenantId) ?? 0;
        owedByTenant.set(split.tenantId, current + split.amount);
      }
    }

    return owedByTenant;
  }

  async getTenantCategoryStatsForMonth(
    householdId: string,
    month: string,
    tenantId: string,
    participantScope: ParticipantScope = "all",
  ): Promise<CategoryExpenseStat[]> {
    const householdTenantIds =
      participantScope === "shared" || participantScope === "personal"
        ? (await this.tenants.findAllByHousehold(householdId)).map((tenant) => tenant.id)
        : [];

    const where = buildExpenseListWhere({
      householdId,
      month,
      participantScope,
      ...(householdTenantIds.length > 0 && { householdTenantIds }),
    });

    const expensesWithSplits = await this.expenses.findAllByWhereWithSplits(where);
    const categoryTotals = new Map<string, { amount: number; expenseCount: number }>();

    const splitResults = await Promise.all(
      expensesWithSplits.map((expense) => this.getSplitsForExpense(expense)),
    );

    for (const [index, expenseSplits] of splitResults.entries()) {
      const expense = expensesWithSplits[index];
      if (!expense) {
        continue;
      }

      const tenantSplit = expenseSplits.find((split) => split.tenantId === tenantId);
      if (!tenantSplit || tenantSplit.amount <= 0) {
        continue;
      }

      const current = categoryTotals.get(expense.categoryId) ?? { amount: 0, expenseCount: 0 };
      categoryTotals.set(expense.categoryId, {
        amount: current.amount + tenantSplit.amount,
        expenseCount: current.expenseCount + 1,
      });
    }

    const groups = Array.from(categoryTotals.entries()).map(([categoryId, stats]) => ({
      categoryId,
      amount: stats.amount,
      expenseCount: stats.expenseCount,
    }));
    const total = groups.reduce((sum, group) => sum + group.amount, 0);
    const categories = await this.categories.findAllByHousehold(householdId);

    return buildCategoryExpenseStats(groups, categories, total);
  }

  private async getSplitsForExpense(expense: PrismaExpense): Promise<ExpenseSplit[]> {
    if (expense.splitMode === "custom") {
      const items = await this.splits.findByExpenseId(expense.id);
      return items.map(toExpenseSplitDto);
    }

    const resolved = await this.defaultSplits.resolveForExpense(
      expense.householdId,
      expense.categoryId,
      expense.createdAt,
    );

    return this.buildDynamicSplits(expense, resolved);
  }

  private buildDynamicSplits(
    expense: PrismaExpense,
    resolved: ResolvedDefaultSplit[],
  ): ExpenseSplit[] {
    if (resolved.length === 0) {
      return [];
    }

    const percentages = resolved.map((split) => split.percentage);
    const total = decimalToNumber(expense.amount);
    const amounts = calculateSplitAmounts(total, percentages);

    return resolved.map((split, index) => {
      const amount = amounts[index];
      if (amount === undefined) {
        throw new ValidationError("Failed to calculate split amounts");
      }
      return {
        id: `${expense.id}:${split.tenantId}`,
        expenseId: expense.id,
        tenantId: split.tenantId,
        amount,
        percentage: split.percentage,
      };
    });
  }

  private async applyParticipantSplits(
    expense: PrismaExpense,
    input: CreateExpenseInput | (UpdateExpenseInput & { householdId: string }),
  ): Promise<void> {
    const householdTenants = await this.tenants.findAllByHousehold(input.householdId);
    const allTenantIds = householdTenants.map((tenant) => tenant.id);
    const participantIds = input.participantIds ?? allTenantIds;

    if (participantIds.length === 0) {
      throw new ValidationError("At least one participant is required");
    }

    const uniqueParticipants = new Set(participantIds);
    if (uniqueParticipants.size !== participantIds.length) {
      throw new ValidationError("Participant ids must be unique");
    }

    const allIncluded =
      participantIds.length === allTenantIds.length &&
      allTenantIds.every((tenantId) => uniqueParticipants.has(tenantId));

    if (input.splitMode === "custom" && input.splits && input.splits.length > 0) {
      await this.expenses.updateSplitMode(expense.id, "custom");
      await this.applyPercentagesToExpense(expense, input.splits);
      return;
    }

    if (allIncluded) {
      await this.splits.replaceForExpense(expense.id, []);
      await this.expenses.updateSplitMode(expense.id, "default");
      return;
    }

    const baseRules = await this.defaultSplits.resolveForExpense(
      input.householdId,
      input.categoryId,
    );

    const redistributed = redistributeSplitsToItems(participantIds, baseRules);
    await this.expenses.updateSplitMode(expense.id, "custom");
    await this.applyPercentagesToExpense(expense, redistributed);
  }

  /** Checked before anything is written: a share must never point at another household's member. */
  private async assertSharesInHousehold(
    input: Pick<CreateExpenseInput, "splits" | "participantIds">,
    householdId: string,
  ): Promise<void> {
    for (const participantId of input.participantIds ?? []) {
      await this.assertTenantInHousehold(
        participantId,
        householdId,
        "Participant not found in this household",
      );
    }
    for (const split of input.splits ?? []) {
      await this.assertTenantInHousehold(
        split.tenantId,
        householdId,
        "Split tenant not found in this household",
      );
    }
  }

  private async applyPercentagesToExpense(
    expense: PrismaExpense,
    splits: { tenantId: string; percentage: number }[],
  ): Promise<ExpenseSplit[]> {
    const percentages = splits.map((split) => split.percentage);
    assertPercentagesSumTo100(percentages);

    const total = decimalToNumber(expense.amount);
    const amounts = calculateSplitAmounts(total, percentages);

    const replaced = await this.splits.replaceForExpense(
      expense.id,
      splits.map((split, index) => {
        const amount = amounts[index];
        if (amount === undefined) {
          throw new ValidationError("Failed to calculate split amounts");
        }
        return {
          tenantId: split.tenantId,
          amount,
          percentage: split.percentage,
        };
      }),
    );

    return replaced.map(toExpenseSplitDto);
  }

  private async assertHouseholdExists(householdId: string): Promise<void> {
    const household = await this.households.findById(householdId);
    if (!household) {
      throw new NotFoundError("Household not found");
    }
  }

  private async assertCategoryInHousehold(
    categoryId: string,
    householdId: string,
  ): Promise<void> {
    const category = await this.categories.findById(categoryId);
    if (!category || category.householdId !== householdId) {
      throw new NotFoundError("Category not found in this household");
    }
  }

  private async assertTenantInHousehold(
    tenantId: string,
    householdId: string,
    message: string,
  ): Promise<void> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant || tenant.householdId !== householdId) {
      throw new NotFoundError(message);
    }
  }
}

export const expenseService = new ExpenseService();
