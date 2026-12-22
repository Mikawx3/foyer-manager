import type { HouseholdRole } from "@foyer/types";
import { describe, expect, it } from "vitest";
import { householdPermissions } from "./household-permissions.ts";

function me(role: HouseholdRole, bankingAllowed = false) {
  return { memberships: [{ householdId: "home", role }], bankingAllowed };
}

describe("householdPermissions", () => {
  it("lets everyone do everything without accounts, except the bank", () => {
    expect(householdPermissions(false, undefined, "home")).toEqual({
      canEdit: true,
      canManage: true,
      canUseBank: false,
    });
  });

  it("keeps an invited guest to looking and adding expenses", () => {
    expect(householdPermissions(true, me("guest", true), "home")).toEqual({
      canEdit: false,
      canManage: false,
      canUseBank: false,
    });
  });

  it("gives a member the household and an admin its management", () => {
    expect(householdPermissions(true, me("member"), "home")).toMatchObject({
      canEdit: true,
      canManage: false,
    });
    expect(householdPermissions(true, me("admin"), "home")).toMatchObject({
      canEdit: true,
      canManage: true,
    });
  });

  it("opens the bank only to accounts on the allow list", () => {
    expect(householdPermissions(true, me("admin", true), "home").canUseBank).toBe(true);
    expect(householdPermissions(true, me("admin", false), "home").canUseBank).toBe(false);
  });

  it("gives nothing in another household or before the account is known", () => {
    expect(householdPermissions(true, me("admin", true), "other").canEdit).toBe(false);
    expect(householdPermissions(true, undefined, "home").canEdit).toBe(false);
  });
});
