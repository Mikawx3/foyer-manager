import { describe, expect, it } from "vitest";
import { swipeTarget } from "../hooks/useSwipeTabs.ts";
import { activeHouseholdTab, householdTabs } from "./household-tabs.ts";

describe("householdTabs", () => {
  it("ends with the budget for a member and with the members for a guest", () => {
    expect(householdTabs(true)).toEqual(["dashboard", "expenses", "balances", "income"]);
    expect(householdTabs(false)).toEqual(["dashboard", "expenses", "balances", "settings/members"]);
  });

  it("finds the open tab and leaves the settings outside", () => {
    const tabs = householdTabs(true);
    expect(activeHouseholdTab("/households/h1/balances/", "h1", tabs)).toBe(2);
    expect(activeHouseholdTab("/households/h1/settings", "h1", tabs)).toBe(-1);
    expect(activeHouseholdTab("/households/h1/settings/members", "h1", tabs)).toBe(-1);
    expect(activeHouseholdTab("/households/h1/settings/members", "h1", householdTabs(false))).toBe(3);
  });
});

describe("swipeTarget", () => {
  it("goes to the next tab when sliding left and back when sliding right", () => {
    expect(swipeTarget(-90, 1, 4)).toBe(2);
    expect(swipeTarget(90, 1, 4)).toBe(0);
  });

  it("stays put on a short slide, at both ends and outside the tabs", () => {
    expect(swipeTarget(-40, 1, 4)).toBeNull();
    expect(swipeTarget(90, 0, 4)).toBeNull();
    expect(swipeTarget(-90, 3, 4)).toBeNull();
    expect(swipeTarget(-90, -1, 4)).toBeNull();
  });
});
