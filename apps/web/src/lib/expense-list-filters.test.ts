import { afterEach, describe, expect, it, vi } from "vitest";
import { todayValue } from "./expense-list-filters.ts";

describe("todayValue", () => {
  const timeZone = process.env.TZ;

  afterEach(() => {
    vi.useRealTimers();
    if (timeZone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = timeZone;
    }
  });

  it("gives the day of the person's own calendar just after midnight", () => {
    process.env.TZ = "Europe/Paris";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T23:30:00Z"));

    expect(todayValue()).toBe("2027-01-01");
  });
});
