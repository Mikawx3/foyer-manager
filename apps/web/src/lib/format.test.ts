import { describe, expect, it } from "vitest";
import { formatCurrency, formatDate, formatPercent, formatShortDate } from "./format.ts";

describe("formatCurrency", () => {
  it("formats EUR in en-US locale", () => {
    expect(formatCurrency(1704.3, "en-US")).toBe("€1,704.30");
  });

  it("formats EUR in fr-FR locale", () => {
    const formatted = formatCurrency(1704.3, "fr-FR");
    expect(formatted).toContain("1");
    expect(formatted).toContain("704");
    expect(formatted).toContain("30");
    expect(formatted).toContain("€");
  });
});

describe("formatDate", () => {
  it("formats long date in en-US locale", () => {
    expect(formatDate("2026-06-05", "en-US")).toBe("June 5, 2026");
  });

  it("formats long date in fr-FR locale", () => {
    const formatted = formatDate("2026-06-05", "fr-FR");
    expect(formatted).toContain("2026");
    expect(formatted.toLowerCase()).toMatch(/juin|5/);
  });
});

describe("formatShortDate", () => {
  const today = new Date("2026-12-23T12:00:00Z");

  it("leaves the year out when it is the current one", () => {
    expect(formatShortDate("2026-12-12T12:00:00Z", "en-US", today)).toBe("Dec 12");
    expect(formatShortDate("2025-12-12T12:00:00Z", "en-US", today)).toBe("Dec 12, 2025");
  });
});

describe("formatPercent", () => {
  it("follows the language and keeps one decimal at most", () => {
    expect(formatPercent(68.34, "en-US")).toBe("68.3%");
    expect(formatPercent(68.34, "fr-FR")).toMatch(/^68,3\s%$/);
    expect(formatPercent(50, "en-US")).toBe("50%");
  });
});
