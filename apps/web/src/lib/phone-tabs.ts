export type PhoneTab = "dashboard" | "expenses" | "balances" | "income" | "settings/members";

/**
 * The four tabs around the "+". A guest cannot open the budget (the API refuses it), so that place
 * shows them the members instead.
 */
export function phoneTabs(canEdit: boolean): PhoneTab[] {
  return ["dashboard", "expenses", "balances", canEdit ? "income" : "settings/members"];
}

export function phoneTabPath(householdId: string, tab: PhoneTab): string {
  return `/households/${householdId}/${tab}`;
}

/** Position of the open tab, or -1 on a screen that is not one of them (settings). */
export function activePhoneTab(pathname: string, householdId: string, tabs: PhoneTab[]): number {
  const path = pathname.replace(/\/+$/, "");
  return tabs.findIndex((tab) => path === phoneTabPath(householdId, tab));
}
