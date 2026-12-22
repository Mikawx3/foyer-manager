import type {
  Expense,
  ExpenseSplit,
  RecurringExpense,
  RecurringFrequency,
  Tenant,
} from "@foyer/types";

export interface RecurringPrefill {
  title: string;
  amount: number;
  category: string;
  paidById: string;
  /** Day of the recorded payment (YYYY-MM-DD). Due dates are counted from it. */
  paidOn: string;
  /** Empty: follow the household's default split. */
  splits: { tenantId: string; percentage: number }[];
}

const MONTHS: Record<Exclude<RecurringFrequency, "weekly">, number> = {
  monthly: 1,
  quarterly: 3,
  yearly: 12,
};

function occurrence(paidOn: string, frequency: RecurringFrequency, index: number): string {
  const [year = 0, month = 1, day = 1] = paidOn.split("-").map(Number);
  if (frequency === "weekly") {
    return new Date(Date.UTC(year, month - 1, day + 7 * index)).toISOString().slice(0, 10);
  }
  const targetMonth = month - 1 + MONTHS[frequency] * index;
  const lastDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/**
 * First due date after a payment that is not in the past: an old expense must not
 * fill the months in between, which are usually recorded already.
 */
export function nextOccurrence(
  paidOn: string,
  frequency: RecurringFrequency,
  today: string,
): string {
  let index = 1;
  while (occurrence(paidOn, frequency, index) < today) {
    index += 1;
  }
  return occurrence(paidOn, frequency, index);
}

/** Percentages of the active members, rounded so they add up to exactly 100. */
function splitPercentages(
  expense: Expense,
  splits: ExpenseSplit[],
  activeIds: Set<string>,
): { tenantId: string; percentage: number }[] {
  const shares = splits
    .filter((split) => activeIds.has(split.tenantId) && split.amount > 0)
    .map((split) => ({
      tenantId: split.tenantId,
      share: split.percentage ?? (split.amount / expense.amount) * 100,
    }));
  const total = shares.reduce((sum, item) => sum + item.share, 0);
  if (total <= 0) {
    return [];
  }
  let assigned = 0;
  return shares.map((item, index) => {
    const percentage =
      index === shares.length - 1
        ? Math.round((100 - assigned) * 100) / 100
        : Math.round((item.share / total) * 10000) / 100;
    assigned += percentage;
    return { tenantId: item.tenantId, percentage };
  });
}

export function recurringPrefillFromExpense(
  expense: Expense,
  splits: ExpenseSplit[],
  activeTenants: Tenant[],
): RecurringPrefill {
  const activeIds = new Set(activeTenants.map((tenant) => tenant.id));
  const shares = splitPercentages(expense, splits, activeIds);
  const followsDefault =
    expense.splitMode === "default" && (shares.length === 0 || shares.length === activeIds.size);
  return {
    title: expense.description,
    amount: expense.amount,
    category: expense.categoryId,
    paidById: activeIds.has(expense.paidByTenantId) ? expense.paidByTenantId : "",
    paidOn: expense.date.slice(0, 10),
    splits: followsDefault ? [] : shares,
  };
}

/** An active rule that already covers this expense: same name, same amount. */
export function findSimilarRecurring(
  expense: Expense,
  rules: RecurringExpense[],
): RecurringExpense | undefined {
  const name = expense.description.trim().toLowerCase();
  return rules.find(
    (rule) =>
      rule.active &&
      rule.title.trim().toLowerCase() === name &&
      Math.abs(rule.amount - expense.amount) < 0.005,
  );
}
