import type { SuggestedSettlement } from "./suggested-settlements.ts";

export interface SettlementView {
  key: string;
  /** Text key in the `phone` namespace, and the name(s) it needs. */
  textKey: "owesYou" | "youOwe" | "owes";
  values: { name: string; toName?: string };
  /** The person to picture next to the line: never the one who is looking. */
  otherName: string;
  tone: "in" | "out" | "neutral";
  suggestion: SuggestedSettlement;
}

/** The same debt read by the person who is looking: "Sam owes you", "You owe Sam". */
export function describeSettlement(
  suggestion: SuggestedSettlement,
  selfTenantId: string | undefined,
  nameOf: (tenantId: string) => string,
): SettlementView {
  const from = nameOf(suggestion.fromTenantId);
  const to = nameOf(suggestion.toTenantId);
  const base = { key: `${suggestion.fromTenantId}-${suggestion.toTenantId}`, suggestion };
  if (suggestion.toTenantId === selfTenantId) {
    return { ...base, textKey: "owesYou", values: { name: from }, otherName: from, tone: "in" };
  }
  if (suggestion.fromTenantId === selfTenantId) {
    return { ...base, textKey: "youOwe", values: { name: to }, otherName: to, tone: "out" };
  }
  return {
    ...base,
    textKey: "owes",
    values: { name: from, toName: to },
    otherName: from,
    tone: "neutral",
  };
}
