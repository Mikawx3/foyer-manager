import type { BankAccountLine, BankAccountPreview, BankAccountSummary } from "@foyer/types";

/**
 * A name for each account, by id. The bank often gives the holder name for all of them, so the
 * type comes first and same names get a number.
 */
export function bankAccountTitles(
  accounts: BankAccountSummary[],
  kindLabel: (kind: BankAccountSummary["kind"]) => string,
): Map<string, string> {
  const baseOf = (account: BankAccountSummary) =>
    account.kind === "other" && account.name ? account.name : kindLabel(account.kind);
  return new Map(
    accounts.map((account) => {
      const base = baseOf(account);
      const alike = accounts.filter((other) => baseOf(other) === base);
      return [account.id, alike.length === 1 ? base : `${base} ${alike.indexOf(account) + 1}`];
    }),
  );
}

/** The line that stands for the payment: itself, or the one it is a copy of. */
function paymentId(line: BankAccountLine): string {
  return line.sameAs ?? line.id;
}

/**
 * How many expenses would wait for review if these accounts were the ones followed. A payment
 * seen on two of them counts once; one already added or ignored does not count.
 */
export function countToReview(accounts: BankAccountPreview[], selected: ReadonlySet<string>): number {
  const waiting = new Set(
    accounts.flatMap((account) =>
      account.lines.filter((line) => !line.handled && line.sameAs === null).map((line) => line.id),
    ),
  );
  const offered = accounts
    .filter((account) => selected.has(account.id))
    .flatMap((account) => account.lines.map(paymentId))
    .filter((id) => waiting.has(id));
  return new Set(offered).size;
}

/** The other account that shows most of the same payments, with how many. */
export function sharedPayments(
  account: BankAccountPreview,
  accounts: BankAccountPreview[],
): { accountId: string; count: number } | null {
  const mine = new Set(account.lines.map(paymentId));
  const [closest] = accounts
    .filter((other) => other.id !== account.id)
    .map((other) => ({
      accountId: other.id,
      count: other.lines.filter((line) => mine.has(paymentId(line))).length,
    }))
    .sort((a, b) => b.count - a.count);
  return closest && closest.count > 0 ? closest : null;
}
