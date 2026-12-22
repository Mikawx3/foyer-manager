import { describe, expect, it } from "vitest";
import { parseBankCallback } from "./bank-callback.ts";

describe("parseBankCallback", () => {
  it("reads the state and the code", () => {
    expect(parseBankCallback("#state=a.b.c&code=x%2By")).toEqual({ state: "a.b.c", code: "x+y" });
  });

  it("reads a refusal and ignores anything else", () => {
    expect(parseBankCallback("#state=s&error=access_denied&next=https://evil.test")).toEqual({
      state: "s",
      error: "access_denied",
    });
  });

  it("returns nothing for an empty fragment", () => {
    expect(parseBankCallback("")).toEqual({});
  });
});
