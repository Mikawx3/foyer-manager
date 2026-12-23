export type HouseholdTab = "dashboard" | "expenses" | "balances" | "income" | "settings/members";

/**
 * The four tabs around the "+". A guest cannot open the budget (the API refuses it), so that place
 * shows them the members instead.
 */
export function householdTabs(canEdit: boolean): HouseholdTab[] {
  return ["dashboard", "expenses", "balances", canEdit ? "income" : "settings/members"];
}

export function householdTabPath(householdId: string, tab: HouseholdTab): string {
  return `/households/${householdId}/${tab}`;
}

/** Position of the open tab, or -1 on a screen that is not one of them (settings). */
export function activeHouseholdTab(pathname: string, householdId: string, tabs: HouseholdTab[]): number {
  const path = pathname.replace(/\/+$/, "");
  return tabs.findIndex((tab) => path === householdTabPath(householdId, tab));
}
