import { describe, expect, it } from "vitest";
import { findDuplicateLines, isSamePayment, type ComparableBankLine } from "./bank-duplicates.js";

function line(id: string, overrides: Partial<ComparableBankLine> = {}): ComparableBankLine {
  return {
    id,
    accountId: "current",
    amount: 12.9,
    currency: "EUR",
    label: "CARTE 18/12/26 LIBRAIRIE DU PARC 2 PARIS",
    bookingDate: new Date("2026-12-21T12:00:00.000Z"),
    handled: false,
    duplicateOfId: null,
    ...overrides,
  };
}

const onCard = { accountId: "card", label: "CARTE 18/12/26 LIBRAIRIE DU PARC 2 CB*0000" };
const day = (value: string) => new Date(`${value}T12:00:00.000Z`);

describe("isSamePayment", () => {
  it("sees one purchase behind two labels that end differently", () => {
    const current = line("a", { label: "CARTE 18/12/26 LIBRAIRIE DU PARC 2" });
    expect(isSamePayment(current, line("b", onCard))).toBe(true);
    expect(isSamePayment(line("b", onCard), current)).toBe(true);
  });

  it("matches a shop name cut to make room for the card number", () => {
    const pairs = [
      ["CARTE 16/12/26 SUMUP *LE KIOSQUE CB*0000", "CARTE 16/12/26 SUMUP *LE KIOSQUE DU GRAN"],
      ["CARTE 16/12/26 SUMUP *PETIT NUA CB*0000", "CARTE 16/12/26 SUMUP *PETIT NUAGE"],
      ["CARTE 16/12/26 GLAC. DEL SOL CO CB*0000", "CARTE 16/12/26 GLAC. DEL SOL CONSTITUCI"],
      ["CARTE 16/12/26 L pizza au four d CB*0000", "CARTE 16/12/26 L pizza au four de bois"],
      ["CARTE 16/12/26 SERVICE METRO 2 CB*0000", "CARTE 16/12/26 SERVICE METRO 2123456"],
      ["CARTE 16/12/26 CAFE DU 1 CB*0000", "CARTE 16/12/26 CAFE DU 11 NOVEMBRE"],
      ["CARTE 16/12/26 PHARMACIE LIL2 CB*0000", "CARTE 16/12/26 PHARMACIE LIL2123456"],
    ];
    for (const [current = "", card = ""] of pairs) {
      const twin = line("b", { accountId: "card", label: card });
      expect(isSamePayment(line("a", { label: current }), twin), current).toBe(true);
    }
  });

  it("ignores accents, case and payment words", () => {
    const a = line("a", { label: "Paiement par carte Épicerie Zoé" });
    const b = line("b", { accountId: "card", label: "EPICERIE ZOE" });
    expect(isSamePayment(a, b)).toBe(true);
  });

  it("keeps apart another price, currency, shop or purchase day", () => {
    const current = line("a", { label: "CARTE 18/12/26 LIBRAIRIE DU PARC" });
    const card = { ...onCard, label: "CARTE 18/12/26 LIBRAIRIE DU PARC" };
    expect(isSamePayment(current, line("b", card))).toBe(true);
    expect(isSamePayment(current, line("b", { ...card, amount: 12.91 }))).toBe(false);
    expect(isSamePayment(current, line("b", { ...card, currency: "USD" }))).toBe(false);
    expect(isSamePayment(current, line("b", { ...card, label: "CARTE 18/12/26 BOULANGERIE" }))).toBe(false);
    expect(isSamePayment(current, line("b", { ...card, label: "CARTE 19/12/26 LIBRAIRIE DU PARC" }))).toBe(
      false,
    );
  });

  it("never pairs two lines of the same account", () => {
    expect(isSamePayment(line("a"), line("b"))).toBe(false);
  });

  it("allows a longer gap only when both labels carry the purchase day", () => {
    const dated = { label: "CARTE 18/12/26 LIBRAIRIE DU PARC" };
    const plain = { label: "LIBRAIRIE DU PARC" };
    const later = { accountId: "card", bookingDate: day("2026-12-26") };
    expect(isSamePayment(line("a", dated), line("b", { ...dated, ...later }))).toBe(true);
    expect(isSamePayment(line("a", plain), line("b", { ...plain, ...later }))).toBe(false);
  });
});

describe("findDuplicateLines", () => {
  const same = { label: "CARTE 18/12/26 LIBRAIRIE DU PARC" };
  const card = { ...same, accountId: "card" };

  it("hides the second line of a purchase", () => {
    expect(findDuplicateLines([line("a", same), line("b", card)])).toEqual([
      { id: "b", duplicateOfId: "a" },
    ]);
  });

  it("keeps two real purchases at the same price as two", () => {
    const found = findDuplicateLines([
      line("a1", same),
      line("a2", same),
      line("b1", card),
      line("b2", card),
    ]);
    expect(found.map((item) => item.id).sort()).toEqual(["b1", "b2"]);
    expect(new Set(found.map((item) => item.duplicateOfId))).toEqual(new Set(["a1", "a2"]));
  });

  it("leaves the extra purchase that only one account shows", () => {
    expect(findDuplicateLines([line("a1", same), line("a2", same), line("b1", card)])).toHaveLength(1);
  });

  it("keeps the line already added or ignored, even when it is the newest", () => {
    expect(findDuplicateLines([line("a", same), line("b", { ...card, handled: true })])).toEqual([
      { id: "a", duplicateOfId: "b" },
    ]);
  });

  it("does nothing when both were already handled", () => {
    const lines = [line("a", { ...same, handled: true }), line("b", { ...card, handled: true })];
    expect(findDuplicateLines(lines)).toEqual([]);
  });

  it("does not reuse a line that already has its twin", () => {
    const lines = [
      line("a", same),
      line("b", { ...card, duplicateOfId: "a" }),
      line("c", { ...card, bookingDate: day("2026-12-22") }),
    ];
    expect(findDuplicateLines(lines)).toEqual([]);
  });

  it("groups the same purchase seen on three accounts behind one line", () => {
    const found = findDuplicateLines([
      line("a", same),
      line("b", card),
      line("c", { ...same, accountId: "joint" }),
    ]);
    expect(found).toEqual([
      { id: "b", duplicateOfId: "a" },
      { id: "c", duplicateOfId: "a" },
    ]);
  });
});
