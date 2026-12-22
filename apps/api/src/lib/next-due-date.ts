import type { RecurringFrequency } from "@foyer/types";

const MONTHS: Record<Exclude<RecurringFrequency, "weekly">, number> = {
  monthly: 1,
  quarterly: 3,
  yearly: 12,
};

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/**
 * Short months use their last day: 31 January is followed by 28 February, never 3 March.
 * `anchor` is the rule's start date, so the following month goes back to the 31st.
 */
export function getNextDueDate(
  current: Date,
  frequency: RecurringFrequency,
  anchor: Date = current,
): Date {
  const next = new Date(current);
  if (frequency === "weekly") {
    next.setUTCDate(next.getUTCDate() + 7);
    return next;
  }
  const year = current.getUTCFullYear();
  const month = current.getUTCMonth();
  const currentDay = current.getUTCDate();
  const wasShortened =
    currentDay === lastDayOfMonth(year, month) && anchor.getUTCDate() > currentDay;
  const day = wasShortened ? anchor.getUTCDate() : currentDay;
  const targetMonth = month + MONTHS[frequency];
  next.setUTCFullYear(year, targetMonth, Math.min(day, lastDayOfMonth(year, targetMonth)));
  return next;
}
