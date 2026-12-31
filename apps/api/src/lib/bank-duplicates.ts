/**
 * Some banks list a card as an account of its own and send each card payment twice: once on
 * the card, once on the current account, with another reference and a slightly different label.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Both labels carry the same purchase day: the bank may book the two lines days apart. */
const SAME_PURCHASE_DAYS = 7;
/** Without a purchase day to compare, the lines must be booked at about the same time. */
const NO_PURCHASE_DAY_DAYS = 2;
export const DUPLICATE_WINDOW_DAYS = SAME_PURCHASE_DAYS;

const DAY_IN_LABEL = /\b(0[1-9]|[12]\d|3[01])[/.](0[1-9]|1[0-2])(?:[/.]\d{2,4})?\b/;
/** Card number some banks add at the end, after cutting the shop name to make room for it. */
const CARD_AT_END = /\s(?:CB\s*)?\*+\s*\d{4}\s*$/i;
const PAYMENT_WORDS = /^(?:(?:PAIEMENT|ACHAT|FACTURE|CARTE|CB|PAR|DU)\s+)+/;

export interface ComparableBankLine {
  id: string;
  accountId: string;
  amount: number;
  currency: string;
  label: string;
  bookingDate: Date;
  /** Already added or ignored. */
  handled: boolean;
  duplicateOfId: string | null;
}

/** The shop alone: no payment words, dates or card number. References are numbers too. */
function shopOf(label: string, numbers: "keep" | "drop"): string {
  return label
    .replace(CARD_AT_END, "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(new RegExp(DAY_IN_LABEL, "g"), " ")
    .replace(/[^A-Z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word.length > 0 && (numbers === "keep" || !/\d/.test(word)))
    .join(" ")
    .replace(PAYMENT_WORDS, "");
}

function purchaseDayOf(label: string): string | null {
  const match = DAY_IN_LABEL.exec(label);
  return match ? `${match[1]}/${match[2]}` : null;
}

/** One label may be cut shorter than the other, anywhere in the name. */
function sameShop(a: string, b: string): boolean {
  return (["keep", "drop"] as const).some((numbers) => {
    const [short = "", long = ""] = [shopOf(a, numbers), shopOf(b, numbers)].sort(
      (x, y) => x.length - y.length,
    );
    return short.length >= 3 && long.startsWith(short);
  });
}

/** True when two lines of two accounts look like one payment. */
export function isSamePayment(a: ComparableBankLine, b: ComparableBankLine): boolean {
  if (
    a.accountId === b.accountId ||
    a.currency !== b.currency ||
    Math.abs(a.amount - b.amount) >= 0.005
  ) {
    return false;
  }
  const [dayA, dayB] = [purchaseDayOf(a.label), purchaseDayOf(b.label)];
  if (dayA && dayB && dayA !== dayB) {
    return false;
  }
  const maxDays = dayA && dayB ? SAME_PURCHASE_DAYS : NO_PURCHASE_DAY_DAYS;
  return gapOf(a, b) <= maxDays * DAY_MS && sameShop(a.label, b.label);
}

function gapOf(a: ComparableBankLine, b: ComparableBankLine): number {
  return Math.abs(a.bookingDate.getTime() - b.bookingDate.getTime());
}

/**
 * Pairs the lines sent twice and says which one to hide. Each line has at most one twin per
 * other account, so two real purchases at the same price stay two. The line already added or
 * ignored is the one kept; otherwise the first of the list, so give the oldest first.
 */
export function findDuplicateLines(
  lines: ComparableBankLine[],
): { id: string; duplicateOfId: string }[] {
  const byPrice = new Map<string, ComparableBankLine[]>();
  for (const line of lines) {
    const key = `${line.currency}|${line.amount.toFixed(2)}`;
    byPrice.set(key, [...(byPrice.get(key) ?? []), line]);
  }
  const pairs = [...byPrice.values()]
    .flatMap((group) =>
      group.flatMap((a, index) =>
        group.slice(index + 1).flatMap((b) => (isSamePayment(a, b) ? [{ a, b, gap: gapOf(a, b) }] : [])),
      ),
    )
    .sort((x, y) => x.gap - y.gap);

  const accountOf = new Map(lines.map((line) => [line.id, line.accountId]));
  const hidden = new Set<string>();
  const kept = new Set<string>();
  /** "line|account": this line already has its twin in that account. */
  const twins = new Set<string>();
  const link = (keptId: string, otherId: string) => {
    twins.add(`${keptId}|${accountOf.get(otherId)}`);
    twins.add(`${otherId}|${accountOf.get(keptId)}`);
  };
  for (const line of lines) {
    if (line.duplicateOfId) {
      hidden.add(line.id);
      kept.add(line.duplicateOfId);
      link(line.duplicateOfId, line.id);
    }
  }

  const found: { id: string; duplicateOfId: string }[] = [];
  for (const { a, b } of pairs) {
    if (
      hidden.has(a.id) ||
      hidden.has(b.id) ||
      twins.has(`${a.id}|${b.accountId}`) ||
      twins.has(`${b.id}|${a.accountId}`)
    ) {
      continue;
    }
    if (a.handled && b.handled) {
      link(a.id, b.id);
      continue;
    }
    const keepsB = b.handled || (!a.handled && kept.has(b.id) && !kept.has(a.id));
    const [keep, hide] = keepsB ? [b, a] : [a, b];
    // A line that already stands for another one is never hidden: both would disappear.
    if (kept.has(hide.id)) {
      continue;
    }
    hidden.add(hide.id);
    kept.add(keep.id);
    link(keep.id, hide.id);
    found.push({ id: hide.id, duplicateOfId: keep.id });
  }
  return found;
}
