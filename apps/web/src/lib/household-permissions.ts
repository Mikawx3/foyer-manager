import type { AuthUser } from "@foyer/types";

export interface HouseholdPermissions {
  /** Everything except the admin's tools. An invited guest only looks and adds expenses. */
  canEdit: boolean;
  canManage: boolean;
  canUseBank: boolean;
}

/**
 * What the screens may offer. The API enforces the same rules. A visitor who
 * started a household without an account is its admin and keeps every right.
 */
export function householdPermissions(
  isCloudMode: boolean,
  me: Pick<AuthUser, "memberships" | "bankingAllowed"> | undefined,
  householdId: string,
): HouseholdPermissions {
  if (!isCloudMode) {
    return { canEdit: true, canManage: true, canUseBank: false };
  }
  const role = me?.memberships.find((item) => item.householdId === householdId)?.role;
  const canEdit = role === "admin" || role === "member";
  return {
    canEdit,
    canManage: role === "admin",
    canUseBank: canEdit && me?.bankingAllowed === true,
  };
}
