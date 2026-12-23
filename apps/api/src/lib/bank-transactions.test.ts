import { describe, expect, it } from "vitest";
import { bankLineFingerprint, bankTransactionLabel, mapBankTransaction } from "./bank-transactions.js";
import type { EbTransaction } from "./enable-banking.js";

function tx(overrides: Partial<EbTransaction> = {}): EbTransaction {
  return {
    entry_reference: "E123",
    transaction_amount: { currency: "EUR", amount: "12.34" },
    credit_debit_indicator: "DBIT",
    status: "BOOK",
    booking_date: "2026-12-05",
    creditor: { name: "  CARREFOUR   CITY " },
    remittance_information: ["CB CARREFOUR 04/12"],
    ...overrides,
  };
}

describe("mapBankTransaction", () => {
  it("keeps a booked debit with the creditor as label", () => {
    const mapped = mapBankTransaction(tx());
    expect(mapped).toEqual({
      externalId: "ref:E123",
      amount: 12.34,
      currency: "EUR",
      label: "CARREFOUR CITY",
      bookingDate: new Date("2026-12-05T12:00:00.000Z"),
    });
  });

  it("skips incoming money and pending lines", () => {
    expect(mapBankTransaction(tx({ credit_debit_indicator: "CRDT" }))).toBeNull();
    expect(mapBankTransaction(tx({ status: "PDNG" }))).toBeNull();
  });

  it("accepts negative amounts and falls back to the value date", () => {
    const mapped = mapBankTransaction(
      tx({ transaction_amount: { currency: "EUR", amount: "-8.5" }, booking_date: null, value_date: "2026-12-06" }),
    );
    expect(mapped?.amount).toBe(8.5);
    expect(mapped?.bookingDate.toISOString()).toBe("2026-12-06T12:00:00.000Z");
  });

  it("rejects lines without a usable amount or date", () => {
    expect(mapBankTransaction(tx({ transaction_amount: { currency: "EUR", amount: "abc" } }))).toBeNull();
    expect(mapBankTransaction(tx({ transaction_amount: { currency: "EUR", amount: "0" } }))).toBeNull();
    expect(
      mapBankTransaction(tx({ booking_date: null, value_date: null, transaction_date: null })),
    ).toBeNull();
  });

  it("hashes the line when the bank gives no reference, stably", () => {
    const first = mapBankTransaction(tx({ entry_reference: null }));
    const second = mapBankTransaction(tx({ entry_reference: "  " }));
    expect(first?.externalId).toMatch(/^hash:[0-9a-f]{40}$/);
    expect(second?.externalId).toBe(first?.externalId);
    const other = mapBankTransaction(tx({ entry_reference: null, booking_date: "2026-12-07" }));
    expect(other?.externalId).not.toBe(first?.externalId);
  });
});

describe("bankTransactionLabel", () => {
  it("uses the payment reference when there is no creditor", () => {
    expect(bankTransactionLabel(tx({ creditor: null }))).toBe("CB CARREFOUR 04/12");
  });

  it("has a fallback", () => {
    expect(bankTransactionLabel(tx({ creditor: null, remittance_information: [] }))).toBe(
      "Opération bancaire",
    );
  });
});

describe("bankLineFingerprint", () => {
  const bank = { aspspName: "Boursorama", aspspCountry: "FR" };
  const line = {
    externalId: "ref:E123",
    amount: 12.3,
    bookingDate: new Date("2026-12-05T12:00:00.000Z"),
  };

  it("is the same for the same line, and holds nothing readable", () => {
    expect(bankLineFingerprint(bank, line)).toBe(bankLineFingerprint({ ...bank }, { ...line }));
    expect(bankLineFingerprint(bank, line)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("differs by bank, reference, amount and day", () => {
    const all = [
      bankLineFingerprint(bank, line),
      bankLineFingerprint({ ...bank, aspspName: "Autre" }, line),
      bankLineFingerprint(bank, { ...line, externalId: "ref:E124" }),
      bankLineFingerprint(bank, { ...line, amount: 12.31 }),
      bankLineFingerprint(bank, { ...line, bookingDate: new Date("2026-12-06T12:00:00.000Z") }),
    ];
    expect(new Set(all).size).toBe(all.length);
  });
});
