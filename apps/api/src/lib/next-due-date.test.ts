import { describe, expect, it } from "vitest";
import { getNextDueDate } from "./next-due-date.ts";

describe("getNextDueDate", () => {
  it("advances weekly by 7 days", () => {
    const current = new Date("2026-06-01T00:00:00.000Z");
    expect(getNextDueDate(current, "weekly")).toEqual(new Date("2026-06-08T00:00:00.000Z"));
  });

  it("advances monthly by one month", () => {
    const current = new Date("2026-06-15T00:00:00.000Z");
    expect(getNextDueDate(current, "monthly")).toEqual(new Date("2026-07-15T00:00:00.000Z"));
  });

  it("advances quarterly by three months", () => {
    const current = new Date("2026-01-10T00:00:00.000Z");
    expect(getNextDueDate(current, "quarterly")).toEqual(new Date("2026-04-10T00:00:00.000Z"));
  });

  it("advances yearly by one year", () => {
    const current = new Date("2026-03-01T00:00:00.000Z");
    expect(getNextDueDate(current, "yearly")).toEqual(new Date("2027-03-01T00:00:00.000Z"));
  });

  it("uses the last day of a short month, then goes back to the start day", () => {
    const start = new Date("2027-01-31T00:00:00.000Z");
    const february = getNextDueDate(start, "monthly", start);
    expect(february).toEqual(new Date("2027-02-28T00:00:00.000Z"));
    expect(getNextDueDate(february, "monthly", start)).toEqual(new Date("2027-03-31T00:00:00.000Z"));
  });

  it("crosses the year and handles 29 February", () => {
    expect(getNextDueDate(new Date("2026-11-30T00:00:00.000Z"), "quarterly")).toEqual(
      new Date("2027-02-28T00:00:00.000Z"),
    );
    const leap = new Date("2028-02-29T00:00:00.000Z");
    expect(getNextDueDate(leap, "yearly", leap)).toEqual(new Date("2029-02-28T00:00:00.000Z"));
  });

  it("keeps a due day the user moved, whatever the start day", () => {
    const start = new Date("2026-01-31T00:00:00.000Z");
    expect(getNextDueDate(new Date("2026-06-15T00:00:00.000Z"), "monthly", start)).toEqual(
      new Date("2026-07-15T00:00:00.000Z"),
    );
  });
});
