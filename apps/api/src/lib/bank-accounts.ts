import type { BankAccountKind } from "@foyer/types";
import type { EbAccount } from "./enable-banking.js";

const MAX_NAME_LENGTH = 100;
const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){10,30}\b/gi;
const LONG_NUMBER = /\b\d(?:[ -]?\d){9,}\b/g;

/** What tells the account apart. The holder name comes last: it is the same everywhere. */
export function bankAccountName(account: EbAccount): string | null {
  for (const value of [account.details, account.product, account.name]) {
    // The app promises not to keep any account or card number, and some banks put them there.
    const name = (value ?? "")
      .replace(IBAN, " ")
      .replace(LONG_NUMBER, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (name.length > 0) {
      return name.slice(0, MAX_NAME_LENGTH);
    }
  }
  return null;
}

export function bankAccountKind(type: string | null): BankAccountKind {
  switch (type) {
    case "CACC":
      return "current";
    case "CARD":
      return "card";
    case "SVGS":
      return "savings";
    default:
      return "other";
  }
}
