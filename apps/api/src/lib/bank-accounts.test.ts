import { describe, expect, it } from "vitest";
import { bankAccountKind, bankAccountName } from "./bank-accounts.js";

describe("bankAccountName", () => {
  it("prefers what tells the account apart over the holder name", () => {
    expect(bankAccountName({ name: "Camille", details: "Carte Visa", currency: "EUR" })).toBe("Carte Visa");
    expect(bankAccountName({ name: "Camille", product: "BoursoBank", currency: "EUR" })).toBe("BoursoBank");
    expect(bankAccountName({ name: " Camille ", details: "", currency: "EUR" })).toBe("Camille");
    expect(bankAccountName({ currency: "EUR" })).toBeNull();
  });

  it("never keeps an account or card number", () => {
    const iban = ["FR76", "3000", "1007", "9412", "3456", "7890", "185"].join(" ");
    expect(bankAccountName({ details: iban, name: "Camille", currency: "EUR" })).toBe("Camille");
    expect(bankAccountName({ details: `Compte ${iban}`, currency: "EUR" })).toBe("Compte");
    expect(bankAccountName({ details: "Carte 4000 0000 0000 0002", currency: "EUR" })).toBe("Carte");
  });
});

describe("bankAccountKind", () => {
  it("knows the common types", () => {
    expect(["CACC", "CARD", "SVGS", "LOAN", null].map(bankAccountKind)).toEqual([
      "current",
      "card",
      "savings",
      "other",
      "other",
    ]);
  });
});
