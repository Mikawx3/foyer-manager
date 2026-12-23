import { beforeEach, describe, expect, it, vi } from "vitest";
import { getExpenses, getSplits } from "./api.ts";
import { fetchMatchingExpenses } from "./fetch-matching-expenses.ts";

vi.mock("./api.ts", () => ({ getExpenses: vi.fn(), getSplits: vi.fn() }));

describe("fetchMatchingExpenses", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reads every page and adds the parts of custom splits only", async () => {
    const pages = [
      [{ id: "1", splitMode: "default" }],
      [{ id: "2", splitMode: "custom" }],
    ];
    vi.mocked(getExpenses).mockImplementation(
      async (_id, filters) =>
        ({ data: pages[(filters?.page ?? 1) - 1] ?? [], totalPages: 2 }) as never,
    );
    vi.mocked(getSplits).mockResolvedValue([{ id: "s" }] as never);

    const result = await fetchMatchingExpenses("h1", { month: "2026-12" });

    expect(result).toEqual([
      { id: "1", splitMode: "default" },
      { id: "2", splitMode: "custom", splits: [{ id: "s" }] },
    ]);
    expect(getExpenses).toHaveBeenCalledTimes(2);
    expect(getSplits).toHaveBeenCalledExactlyOnceWith("2");
  });
});
