import type { Expense, ExpenseSplit, RecurringExpense, Tenant } from "@foyer/types";
import { describe, expect, it } from "vitest";
import {
  findSimilarRecurring,
  nextOccurrence,
  recurringPrefillFromExpense,
} from "./recurring-prefill.ts";

const tenant = (id: string) => ({ id, name: id, active: true }) as unknown as Tenant;
const split = (tenantId: string, amount: number, percentage?: number) =>
  ({ id: `s-${tenantId}`, expenseId: "e1", tenantId, amount, percentage }) as ExpenseSplit;
const expense = (over: Partial<Expense> = {}): Expense => ({
  id: "e1",
  amount: 30,
  description: "Internet",
  categoryId: "c1",
  paidByTenantId: "a",
  householdId: "h1",
  splitMode: "default",
  date: "2026-12-05T00:00:00.000Z",
  createdAt: "2026-12-05T00:00:00.000Z",
  ...over,
});

describe("nextOccurrence", () => {
  it("moves one period after a recent payment", () => {
    expect(nextOccurrence("2026-12-05", "weekly", "2026-12-06")).toBe("2026-12-12");
    expect(nextOccurrence("2026-12-05", "monthly", "2026-12-22")).toBe("2027-01-05");
    expect(nextOccurrence("2026-12-05", "quarterly", "2026-12-22")).toBe("2027-03-05");
    expect(nextOccurrence("2026-12-05", "yearly", "2026-12-22")).toBe("2027-12-05");
  });

  it("skips the periods already gone, and keeps a payment due today", () => {
    expect(nextOccurrence("2026-08-05", "monthly", "2026-12-22")).toBe("2027-01-05");
    expect(nextOccurrence("2026-11-22", "monthly", "2026-12-22")).toBe("2026-12-22");
  });

  it("uses the last day of a short month", () => {
    expect(nextOccurrence("2027-01-31", "monthly", "2027-02-01")).toBe("2027-02-28");
    expect(nextOccurrence("2027-01-31", "monthly", "2027-03-01")).toBe("2027-03-31");
  });
});

describe("recurringPrefillFromExpense", () => {
  const members = [tenant("a"), tenant("b"), tenant("c")];

  it("follows the default split when everyone takes part", () => {
    const splits = [split("a", 10, 33.33), split("b", 10, 33.33), split("c", 10, 33.33)];
    expect(recurringPrefillFromExpense(expense(), splits, members)).toEqual({
      title: "Internet",
      amount: 30,
      category: "c1",
      paidById: "a",
      paidOn: "2026-12-05",
      splits: [],
    });
  });

  it("keeps a custom split, adding up to 100", () => {
    const splits = [split("a", 10, 33.33), split("b", 10, 33.33), split("c", 10, 33.33)];
    const result = recurringPrefillFromExpense(expense({ splitMode: "custom" }), splits, members);
    expect(result.splits.reduce((sum, item) => sum + item.percentage, 0)).toBeCloseTo(100, 5);
    expect(result.splits).toHaveLength(3);
  });

  it("keeps the participants when only some of them share the expense", () => {
    const result = recurringPrefillFromExpense(
      expense(),
      [split("a", 15), split("b", 15), split("c", 0)],
      members,
    );
    expect(result.splits).toEqual([
      { tenantId: "a", percentage: 50 },
      { tenantId: "b", percentage: 50 },
    ]);
  });

  it("leaves archived members out", () => {
    const result = recurringPrefillFromExpense(
      expense({ splitMode: "custom", paidByTenantId: "gone" }),
      [split("a", 15, 50), split("gone", 15, 50)],
      members,
    );
    expect(result.paidById).toBe("");
    expect(result.splits).toEqual([{ tenantId: "a", percentage: 100 }]);
  });
});

describe("findSimilarRecurring", () => {
  const rule = (over: Partial<RecurringExpense>) =>
    ({ id: "r1", title: "internet ", amount: 30, active: true, ...over }) as RecurringExpense;

  it("finds an active rule with the same name and amount only", () => {
    expect(findSimilarRecurring(expense(), [rule({})])?.id).toBe("r1");
    expect(findSimilarRecurring(expense(), [rule({ amount: 31 })])).toBeUndefined();
    expect(findSimilarRecurring(expense(), [rule({ active: false })])).toBeUndefined();
  });
});
