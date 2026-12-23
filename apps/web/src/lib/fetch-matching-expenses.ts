import type { Expense } from "@foyer/types";
import { getExpenses, getSplits } from "./api.ts";
import type { ExpenseListFilters } from "./expense-list-filters.ts";

/** The API returns at most 100 expenses at a time. */
const PAGE_SIZE = 100;

/** Every expense matching the filters, with the parts of those shared in a custom way. */
export async function fetchMatchingExpenses(
  householdId: string,
  filters: Omit<ExpenseListFilters, "page" | "limit">,
): Promise<Expense[]> {
  const expenses: Expense[] = [];
  for (let page = 1; ; page += 1) {
    const result = await getExpenses(householdId, { ...filters, page, limit: PAGE_SIZE });
    expenses.push(...result.data);
    if (page >= result.totalPages || result.data.length === 0) {
      break;
    }
  }
  return Promise.all(
    expenses.map(async (expense) =>
      expense.splitMode === "custom" ? { ...expense, splits: await getSplits(expense.id) } : expense,
    ),
  );
}
