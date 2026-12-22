import type { AuthResponse, AuthUser, LoginPayload, RegisterPayload } from "@foyer/types";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { ConflictError, UnauthorizedError, ValidationError } from "../errors/app.errors.js";
import { verifyGoogleIdToken, type GoogleTokenVerifier } from "../lib/google-identity.js";
import { GUEST_TOKEN_EXPIRES_IN, isGuestExpired } from "../lib/guest-access.js";
import { signToken } from "../lib/jwt.js";
import { isBankingAllowed } from "../lib/bank-allowlist.js";
import { isBankingConfigured } from "../lib/enable-banking.js";
import { resolveBearerAccess } from "../lib/user-access.js";
import { logProductEvent } from "../lib/product-event.js";
import { toHouseholdDto } from "../lib/mappers.js";
import {
  householdMemberRepository,
  type HouseholdMemberRepository,
} from "../repositories/household-member.repository.js";
import { householdRepository } from "../repositories/household.repository.js";
import { userRepository, type UserRepository } from "../repositories/user.repository.js";
import { parseHouseholdRole } from "../lib/household-role.js";
import type { GoogleAuthInput, LoginInput, RegisterInput } from "../validators/auth.validator.js";

const BCRYPT_ROUNDS = 10;
/** Same answer whether the address is unknown, Google-only or the password is wrong. */
const LOGIN_FAILED = "Invalid email or password. If you signed up with Google, use the Google button";

let decoyHash: Promise<string> | undefined;

/** Unknown addresses cost the same time as known ones, so timing does not reveal accounts. */
function getDecoyHash(): Promise<string> {
  decoyHash ??= bcrypt.hash(randomBytes(16).toString("hex"), BCRYPT_ROUNDS);
  return decoyHash;
}

function resolveHouseholdName(
  requested: string | undefined,
  profileName: string | null,
  email: string,
): string {
  const fromRequest = requested?.trim();
  if (fromRequest) {
    return fromRequest;
  }
  const fromProfile = profileName?.trim();
  if (fromProfile) {
    return fromProfile.slice(0, 255);
  }
  const localPart = email.split("@")[0]?.trim();
  if (localPart) {
    return localPart.slice(0, 255);
  }
  return "My household";
}

export class AuthService {
  constructor(
    private readonly users: UserRepository = userRepository,
    private readonly verifyGoogleToken: GoogleTokenVerifier = verifyGoogleIdToken,
    private readonly members: HouseholdMemberRepository = householdMemberRepository,
  ) {}

  recordSignupStarted(): void {
    logProductEvent({ name: "signup_started" });
  }

  async startGuest(): Promise<AuthResponse> {
    const user = await this.users.createGuest();
    const token = await signToken(
      { userId: user.id, sessionVersion: user.sessionVersion },
      GUEST_TOKEN_EXPIRES_IN,
    );
    return { token, householdId: null, isNewAccount: false };
  }

  async resolveGuestCaller(authorization: string | undefined): Promise<string | undefined> {
    const access = await resolveBearerAccess(authorization);
    return access?.isGuest ? access.userId : undefined;
  }

  async register(input: RegisterInput): Promise<AuthResponse> {
    const existing = await this.users.findByEmail(input.email);
    if (existing) {
      throw new ConflictError("Email already registered");
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const { user, householdId } = await this.users.createWithHousehold({
      email: input.email,
      passwordHash,
      householdName: input.householdName,
    });

    logProductEvent({ name: "account_created", method: "email" });
    return this.issueSession(user, householdId, true);
  }

  async signOutEverywhere(userId: string): Promise<void> {
    await this.users.endSessions(userId);
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.users.findByEmail(input.email);
    const valid = await bcrypt.compare(input.password, user?.password ?? (await getDecoyHash()));
    if (!user?.password || !valid) {
      throw new UnauthorizedError(LOGIN_FAILED);
    }

    const householdId = await this.resolveSessionHouseholdId(user.id);
    return this.issueSession(user, householdId, false);
  }

  async loginWithGoogle(input: GoogleAuthInput, guestUserId?: string): Promise<AuthResponse> {
    const identity = await this.verifyGoogleToken(input.idToken);
    if (!identity.emailVerified) {
      throw new UnauthorizedError("Google email is not verified");
    }

    const email = identity.email.trim().toLowerCase();
    if (guestUserId) {
      return this.claimGuestWithGoogle(
        guestUserId,
        identity.sub,
        email,
        input.confirmExistingAccount === true,
      );
    }

    const linked = await this.users.findByGoogleSub(identity.sub);
    if (linked) {
      const householdId = await this.resolveSessionHouseholdId(linked.id);
      return this.issueSession(linked, householdId, false);
    }

    const existing = await this.users.findByEmail(email);
    if (existing) {
      if (existing.googleSub && existing.googleSub !== identity.sub) {
        throw new ConflictError("This email is already linked to another Google account");
      }
      const user = existing.googleSub
        ? existing
        : await this.users.linkGoogleSub(existing.id, identity.sub);
      const householdId = await this.resolveSessionHouseholdId(user.id);
      return this.issueSession(user, householdId, false);
    }

    const householdName = resolveHouseholdName(input.householdName, identity.name, email);
    const { user, householdId } = await this.users.createWithHousehold({
      email,
      passwordHash: null,
      googleSub: identity.sub,
      householdName,
    });
    logProductEvent({ name: "account_created", method: "google" });
    return this.issueSession(user, householdId, true);
  }

  private async claimGuestWithGoogle(
    guestUserId: string,
    googleSub: string,
    email: string,
    confirmExistingAccount: boolean,
  ): Promise<AuthResponse> {
    const guest = await this.users.findById(guestUserId);
    if (!guest?.isGuest) {
      throw new ValidationError("Only a guest visit can become an account");
    }
    if (isGuestExpired(guest.lastSeenAt)) {
      throw new ValidationError("Guest visit expired");
    }

    const linked = await this.users.findByGoogleSub(googleSub);
    const byEmail = linked ?? (await this.users.findByEmail(email));
    const other = byEmail && byEmail.id !== guest.id ? byEmail : null;

    if (other) {
      if (other.isGuest) {
        throw new ConflictError("Email already registered");
      }
      if (other.googleSub && other.googleSub !== googleSub) {
        throw new ConflictError("This email is already linked to another Google account");
      }
      if (!confirmExistingAccount) {
        throw new ConflictError("This Google account already exists", { code: "existing_account" });
      }
      await this.users.adoptGuestHousehold(guest.id, other.id, googleSub);
      logProductEvent({ name: "guest_converted" });
      const householdId = await this.resolveSessionHouseholdId(other.id);
      const account = (await this.users.findById(other.id)) ?? other;
      return this.issueSession(account, householdId, false);
    }

    const account = await this.users.promoteGuestWithGoogle(guest.id, email, googleSub);
    logProductEvent({ name: "guest_converted" });
    const householdId = await this.resolveSessionHouseholdId(guest.id);
    return this.issueSession(account, householdId, false);
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedError("User not found");
    }

    const memberships = await this.members.listByUser(userId);
    const summaries = memberships.map((membership) => ({
      householdId: membership.householdId,
      role: parseHouseholdRole(membership.role),
    }));
    const only = summaries.length === 1 ? summaries[0] : undefined;
    const household = only
      ? await householdRepository.findById(only.householdId)
      : null;

    return {
      userId: user.id,
      email: user.email,
      isGuest: user.isGuest,
      bankingAllowed: isBankingConfigured() && isBankingAllowed(user),
      householdId: household && only ? only.householdId : null,
      household: household ? toHouseholdDto(household) : null,
      memberships: summaries,
    };
  }

  private async resolveSessionHouseholdId(userId: string): Promise<string | null> {
    const memberships = await this.members.listByUser(userId);
    if (memberships.length !== 1) {
      return null;
    }
    return memberships[0]?.householdId ?? null;
  }

  private async issueSession(
    user: { id: string; sessionVersion: number },
    householdId: string | null,
    isNewAccount: boolean,
  ): Promise<AuthResponse> {
    const token = await signToken({ userId: user.id, sessionVersion: user.sessionVersion });
    return { token, householdId, isNewAccount };
  }
}

export const authService = new AuthService();

export type { RegisterPayload, LoginPayload };
