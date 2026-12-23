import type { QueryClient } from "@tanstack/react-query";

/** After anything that changes amounts: the lists, the totals and the balances are read again. */
export function invalidateAmounts(queryClient: QueryClient, householdId: string): void {
  for (const scope of ["expenses", "expense-stats", "income-stats", "balances"]) {
    void queryClient.invalidateQueries({ queryKey: [scope, householdId] });
  }
}
