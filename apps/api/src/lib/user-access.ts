import { UnauthorizedError } from "../errors/app.errors.js";
import { isBankingAllowed } from "./bank-allowlist.js";
import { isGuestExpired, shouldRefreshGuestSeen } from "./guest-access.js";
import { parseHouseholdRole } from "./household-role.js";
import { verifyToken, type JwtPayload } from "./jwt.js";
import {
  householdMemberRepository,
  type HouseholdMemberRepository,
} from "../repositories/household-member.repository.js";
import { userRepository, type UserRepository } from "../repositories/user.repository.js";

export interface AuthMembership {
  householdId: string;
  role: ReturnType<typeof parseHouseholdRole>;
}

export interface AuthContext {
  userId: string;
  isGuest: boolean;
  /** The bank feature is limited to the accounts the operator listed. */
  bankingAllowed?: boolean;
  memberships: AuthMembership[];
}

export async function loadUserAccess(
  session: JwtPayload,
  users: UserRepository = userRepository,
  members: HouseholdMemberRepository = householdMemberRepository,
): Promise<AuthContext> {
  const user = await users.findById(session.userId);
  if (!user) {
    throw new UnauthorizedError("User not found");
  }
  if ((session.sessionVersion ?? 0) !== user.sessionVersion) {
    throw new UnauthorizedError("Session ended. Sign in again");
  }
  if (user.isGuest && isGuestExpired(user.lastSeenAt)) {
    throw new UnauthorizedError("Guest visit expired");
  }
  if (user.isGuest && shouldRefreshGuestSeen(user.lastSeenAt)) {
    await users.touchLastSeen(user.id);
  }

  const memberships = await members.listByUser(user.id);
  return {
    userId: user.id,
    isGuest: user.isGuest,
    bankingAllowed: isBankingAllowed(user),
    memberships: memberships.map((membership) => ({
      householdId: membership.householdId,
      role: parseHouseholdRole(membership.role),
    })),
  };
}

/** Resolves an `Authorization: Bearer` header outside the auth middleware. Undefined when absent or no longer valid. */
export async function resolveBearerAccess(
  authorization: string | undefined,
): Promise<AuthContext | undefined> {
  if (!authorization?.startsWith("Bearer ")) {
    return undefined;
  }
  try {
    return await loadUserAccess(await verifyToken(authorization.slice("Bearer ".length)));
  } catch {
    return undefined;
  }
}
