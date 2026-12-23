import { ArrowRightLeft, ChartPie, House, ReceiptText, Users, type LucideIcon } from "lucide-react";
import type { HouseholdTab } from "../../lib/household-tabs.ts";

/** Name (`app` texts) and picture of each tab, the same on a phone and on a computer. */
export const TAB_LOOK: Record<HouseholdTab, { labelKey: string; icon: LucideIcon }> = {
  dashboard: { labelKey: "home", icon: House },
  expenses: { labelKey: "expenses", icon: ReceiptText },
  balances: { labelKey: "balances", icon: ArrowRightLeft },
  income: { labelKey: "budget", icon: ChartPie },
  "settings/members": { labelKey: "members", icon: Users },
};
