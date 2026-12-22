import type { HouseholdRole } from "@foyer/types";
import type { Context } from "hono";
import { ForbiddenError } from "../errors/app.errors.js";
import { isLocalDeployment } from "./deployment.js";
import { getAuth } from "../middleware/auth.middleware.js";

export function currentUserId(c: Context): string | undefined {
  if (isLocalDeployment()) {
    return undefined;
  }
  return getAuth(c).userId;
}

export function assertHouseholdAccess(c: Context, householdId: string): HouseholdRole {
  if (isLocalDeployment()) {
    return "admin";
  }

  const auth = getAuth(c);
  const membership = auth.memberships.find((item) => item.householdId === householdId);
  if (!membership) {
    throw new ForbiddenError("Access denied to this household");
  }
  return membership.role;
}

/** Everyone but invited guests, who can only look and add expenses. */
export function assertHouseholdMember(c: Context, householdId: string): HouseholdRole {
  const role = assertHouseholdAccess(c, householdId);
  if (role === "guest") {
    throw new ForbiddenError("Create an account to do this");
  }
  return role;
}

export function assertHouseholdAdmin(c: Context, householdId: string): void {
  const role = assertHouseholdAccess(c, householdId);
  if (isLocalDeployment()) {
    return;
  }
  if (role !== "admin") {
    throw new ForbiddenError("Only an admin can do this");
  }
}
