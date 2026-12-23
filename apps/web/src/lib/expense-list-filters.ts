export type ParticipantScope = "shared" | "personal" | "all";

export interface ExpenseListFilters {
  page: number;
  limit: number;
  month: string;
  categoryId?: string;
  search?: string;
  participantScope?: ParticipantScope;
}

export function currentMonthValue(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${now.getFullYear()}-${month}`;
}

/** Today on the person's own calendar, not in UTC (which is still yesterday after midnight). */
export function todayValue(): string {
  return `${currentMonthValue()}-${String(new Date().getDate()).padStart(2, "0")}`;
}
