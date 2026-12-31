import type { BankAccountLine, BankAccountPreview } from "@foyer/types";
import { describe, expect, it } from "vitest";
import { bankAccountTitles, countToReview, sharedPayments } from "./bank-accounts.ts";

function line(id: string, overrides: Partial<BankAccountLine> = {}): BankAccountLine {
  return {
    id,
    label: "Librairie du Parc",
    amount: 12.9,
    currency: "EUR",
    bookingDate: "2026-12-21T12:00:00.000Z",
    handled: false,
    sameAs: null,
    ...overrides,
  };
}

function account(id: string, overrides: Partial<BankAccountPreview> = {}): BankAccountPreview {
  return { id, name: null, kind: "current", currency: "EUR", followed: true, lines: [], ...overrides };
}

describe("bankAccountTitles", () => {
  const titles = (...accounts: BankAccountPreview[]) => [
    ...bankAccountTitles(accounts, (kind) => kind).values(),
  ];

  it("uses the type, since the holder name is the same everywhere", () => {
    expect(titles(account("a", { name: "Camille" }), account("b", { name: "Camille", kind: "card" }))).toEqual(
      ["current", "card"],
    );
  });

  it("falls back to the name when the type says nothing", () => {
    expect(titles(account("a", { name: "Compte joint", kind: "other" }), account("b", { kind: "other" }))).toEqual(
      ["Compte joint", "other"],
    );
  });

  it("numbers accounts that would look the same", () => {
    expect(titles(account("a"), account("b"), account("c", { kind: "card" }))).toEqual([
      "current 1",
      "current 2",
      "card",
    ]);
  });
});

describe("countToReview", () => {
  const current = account("current", { lines: [line("a1"), line("a2"), line("a3", { handled: true })] });
  const card = account("card", {
    kind: "card",
    lines: [line("b1", { sameAs: "a1" }), line("b3", { sameAs: "a3" }), line("b4")],
  });
  const count = (...selected: string[]) => countToReview([current, card], new Set(selected));

  it("counts a payment seen on both accounts once", () => {
    expect(count("current", "card")).toBe(3);
  });

  it("counts what each account alone would bring", () => {
    expect(count("current")).toBe(2);
    expect(count("card")).toBe(2);
    expect(count()).toBe(0);
  });

  it("leaves out a copy of a line that is not shown any more", () => {
    const orphan = account("card", { lines: [line("b", { sameAs: "gone" })] });
    expect(countToReview([orphan], new Set(["card"]))).toBe(0);
  });
});

describe("sharedPayments", () => {
  it("names the account with the same payments, both ways", () => {
    const current = account("current", { lines: [line("a1"), line("a2")] });
    const card = account("card", { lines: [line("b1", { sameAs: "a1" })] });
    const savings = account("savings", { lines: [line("c1")] });
    const all = [current, card, savings];
    expect(sharedPayments(current, all)).toEqual({ accountId: "card", count: 1 });
    expect(sharedPayments(card, all)).toEqual({ accountId: "current", count: 1 });
    expect(sharedPayments(savings, all)).toBeNull();
  });
});
