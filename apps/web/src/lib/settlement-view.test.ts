import { describe, expect, it } from "vitest";
import { describeSettlement } from "./settlement-view.ts";

const names: Record<string, string> = { a: "Camille", b: "Sam", c: "Noé" };
const nameOf = (id: string) => names[id] ?? "?";
const suggestion = { fromTenantId: "b", toTenantId: "a", amount: 12 };

describe("describeSettlement", () => {
  it("reads the debt from the side of the person who is looking", () => {
    expect(describeSettlement(suggestion, "a", nameOf)).toMatchObject({
      textKey: "owesYou",
      values: { name: "Sam" },
      otherName: "Sam",
      tone: "in",
    });
    expect(describeSettlement(suggestion, "b", nameOf)).toMatchObject({
      textKey: "youOwe",
      values: { name: "Camille" },
      otherName: "Camille",
      tone: "out",
    });
  });

  it("names both people when the debt is between others or nobody is known", () => {
    const expected = { textKey: "owes", values: { name: "Sam", toName: "Camille" }, tone: "neutral" };
    expect(describeSettlement(suggestion, "c", nameOf)).toMatchObject(expected);
    expect(describeSettlement(suggestion, undefined, nameOf)).toMatchObject(expected);
  });
});
