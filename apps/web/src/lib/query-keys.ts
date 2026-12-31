import type { ExpenseListFilters } from "./expense-list-filters.ts";

export const queryKeys = {
  config: ["config"] as const,
  me: ["auth", "me"] as const,
  households: ["households"] as const,
  household: (id: string) => ["households", id] as const,
  householdAccess: (householdId: string) => ["households", householdId, "access"] as const,
  householdInvites: (householdId: string) => ["households", householdId, "invites"] as const,
  householdDeletionPreview: (householdId: string) =>
    ["households", householdId, "deletion-preview"] as const,
  tenants: (householdId: string) => ["tenants", householdId] as const,
  /** Refreshed together with `tenants`: an invalidation of that key covers this one. */
  tenantsWithArchived: (householdId: string) => ["tenants", householdId, "archived"] as const,
  categories: (householdId: string) => ["categories", householdId] as const,
  expenses: (householdId: string, filters: ExpenseListFilters) =>
    ["expenses", householdId, filters] as const,
  expensePages: (householdId: string, filters: Omit<ExpenseListFilters, "page">) =>
    ["expenses", householdId, "pages", filters] as const,
  expensesAll: (householdId: string) => ["expenses", householdId, "all"] as const,
  splits: (expenseId: string) => ["splits", expenseId] as const,
  balances: (householdId: string, period: "all" | "current" = "all") =>
    ["balances", householdId, period] as const,
  settlements: (householdId: string) => ["settlements", householdId] as const,
  recurringExpenses: (householdId: string) => ["recurring-expenses", householdId] as const,
  incomes: (householdId: string, month: string) => ["incomes", householdId, month] as const,
  incomeTemplates: (householdId: string) => ["income-templates", householdId] as const,
  incomeStats: (
    householdId: string,
    month: string,
    participantScope: string = "all",
    focusTenantId?: string,
  ) => ["income-stats", householdId, month, participantScope, focusTenantId ?? "all"] as const,
  expenseStats: (householdId: string, month: string, participantScope: string = "all") =>
    ["expense-stats", householdId, month, participantScope] as const,
  defaultSplits: (householdId: string) => ["default-splits", householdId] as const,
  bankConnections: (householdId: string) => ["bank", householdId, "connections"] as const,
  bankAccounts: (householdId: string, connectionId: string) =>
    ["bank", householdId, "accounts", connectionId] as const,
  bankTransactions: (householdId: string) => ["bank", householdId, "transactions"] as const,
  bankInstitutions: (householdId: string, country: string) =>
    ["bank", householdId, "institutions", country] as const,
  resolvedDefaultSplits: (householdId: string, categoryId: string) =>
    ["default-splits", householdId, "resolve", categoryId] as const,
};
