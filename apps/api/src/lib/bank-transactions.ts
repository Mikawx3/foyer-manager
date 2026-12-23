import { createHash } from "node:crypto";
import type { EbTransaction } from "./enable-banking.js";

export interface MappedBankTransaction {
  externalId: string;
  amount: number;
  currency: string;
  label: string;
  bookingDate: Date;
}

const MAX_LABEL_LENGTH = 200;

function clean(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

/** Best human label: who was paid, else the payment reference text. */
export function bankTransactionLabel(tx: EbTransaction): string {
  const candidates = [
    clean(tx.creditor?.name),
    ...(tx.remittance_information ?? []).map(clean),
    clean(tx.note),
  ];
  const label = candidates.find((candidate) => candidate.length > 0) ?? "Opération bancaire";
  return label.slice(0, MAX_LABEL_LENGTH);
}

/**
 * Keeps booked outgoing payments only (card payments, debits, transfers out).
 * Pending lines are skipped: they come back booked, often with other ids.
 */
export function mapBankTransaction(tx: EbTransaction): MappedBankTransaction | null {
  if (tx.credit_debit_indicator !== "DBIT" || tx.status !== "BOOK") {
    return null;
  }
  const amount = Math.abs(Number.parseFloat(tx.transaction_amount.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  const day = tx.booking_date ?? tx.value_date ?? tx.transaction_date;
  if (!day) {
    return null;
  }
  const bookingDate = new Date(`${day.slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(bookingDate.getTime())) {
    return null;
  }
  const label = bankTransactionLabel(tx);
  const roundedAmount = Math.round(amount * 100) / 100;
  return {
    externalId: bankTransactionExternalId(tx, day.slice(0, 10), roundedAmount, label),
    amount: roundedAmount,
    currency: tx.transaction_amount.currency,
    label,
    bookingDate,
  };
}

/**
 * The bank's entry reference when there is one. Otherwise a hash of the line,
 * so the same line fetched twice is stored once.
 */
export function bankTransactionExternalId(
  tx: EbTransaction,
  day: string,
  amount: number,
  label: string,
): string {
  const reference = clean(tx.entry_reference);
  if (reference.length > 0) {
    return `ref:${reference}`;
  }
  const fingerprint = [day, amount.toFixed(2), label, clean(tx.transaction_id)].join("|");
  return `hash:${createHash("sha256").update(fingerprint).digest("hex").slice(0, 40)}`;
}

/**
 * Recognises a line after the bank was disconnected and connected again. The bank keeps the same
 * reference across connections, but only within one account: day and amount tell accounts apart.
 */
export function bankLineFingerprint(
  bank: { aspspName: string; aspspCountry: string },
  line: { externalId: string; amount: number; bookingDate: Date },
): string {
  const parts = [
    bank.aspspCountry,
    bank.aspspName,
    line.externalId,
    line.amount.toFixed(2),
    isoDay(line.bookingDate),
  ];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

/** YYYY-MM-DD in UTC. */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
