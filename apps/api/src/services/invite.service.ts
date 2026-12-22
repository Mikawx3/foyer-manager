import {
  SOLO_SELF_NAME,
  type AcceptInviteResponse,
  type HouseholdRole,
  type HouseholdAccessMember,
  type HouseholdInviteCreated,
  type HouseholdInvitePreview,
  type HouseholdOpenInvite,
} from "@foyer/types";
import type { User } from "@prisma/client";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../errors/app.errors.js";
import { GUEST_TTL_MS, GUEST_TOKEN_EXPIRES_IN, isGuestExpired } from "../lib/guest-access.js";
import { claimTenantForUser } from "./tenant-claim.js";
import {
  householdInviteRepository,
  type HouseholdInviteRepository,
} from "../repositories/household-invite.repository.js";
import {
  householdMemberRepository,
  type HouseholdMemberRepository,
} from "../repositories/household-member.repository.js";
import {
  householdRepository,
  type HouseholdRepository,
} from "../repositories/household.repository.js";
import {
  tenantRepository,
  type TenantRepository,
} from "../repositories/tenant.repository.js";
import { userRepository, type UserRepository } from "../repositories/user.repository.js";
import { generateMemberEmail } from "../lib/member-email.js";
import { parseHouseholdRole } from "../lib/household-role.js";
import { signToken } from "../lib/jwt.js";
import { logProductEvent } from "../lib/product-event.js";

const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const BCRYPT_ROUNDS = 10;
/** Stops a leaked link from filling a household. */
const MAX_HOUSEHOLD_ACCESS = 50;

function displayNameFromEmail(email: string): string {
  const localPart = email.split("@")[0]?.trim();
  if (localPart && localPart.length > 0) {
    return localPart.slice(0, 80);
  }
  return "Member";
}

export class InviteService {
  constructor(
    private readonly invites: HouseholdInviteRepository = householdInviteRepository,
    private readonly households: HouseholdRepository = householdRepository,
    private readonly members: HouseholdMemberRepository = householdMemberRepository,
    private readonly users: UserRepository = userRepository,
    private readonly tenants: TenantRepository = tenantRepository,
  ) {}

  async create(householdId: string, createdById: string): Promise<HouseholdInviteCreated> {
    const household = await this.households.findById(householdId);
    if (!household) {
      throw new NotFoundError("Household not found");
    }

    const adminTenant = await this.tenants.findByHouseholdAndUser(householdId, createdById);
    if (
      !adminTenant ||
      !adminTenant.active ||
      adminTenant.name.trim() === SOLO_SELF_NAME
    ) {
      throw new ConflictError("Choose your name before inviting someone");
    }

    const invite = await this.invites.create({
      token: randomBytes(32).toString("base64url"),
      householdId,
      createdById,
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    });

    logProductEvent({ name: "invite_created" });
    return {
      token: invite.token,
      expiresAt: invite.expiresAt.toISOString(),
    };
  }

  async listOpen(householdId: string): Promise<HouseholdOpenInvite[]> {
    const invites = await this.invites.listOpen(householdId, new Date());
    return invites.map((invite) => ({
      id: invite.id,
      createdAt: invite.createdAt.toISOString(),
      expiresAt: invite.expiresAt.toISOString(),
    }));
  }

  async cancel(householdId: string, inviteId: string): Promise<void> {
    if (!(await this.invites.delete(inviteId, householdId))) {
      throw new NotFoundError("Invite not found");
    }
  }

  async preview(token: string): Promise<HouseholdInvitePreview> {
    const invite = await this.requireOpenInvite(token);
    const household = await this.households.findById(invite.householdId);
    if (!household) {
      throw new NotFoundError("Household not found");
    }
    const tenants = await this.tenants.findAllByHousehold(invite.householdId);
    return {
      householdId: household.id,
      householdName: household.name,
      members: tenants
        .filter((tenant) => tenant.active)
        .map((tenant) => ({
          id: tenant.id,
          name: tenant.name,
          color: tenant.color,
          claimed: tenant.userId !== null,
        })),
    };
  }

  async listAccess(householdId: string, viewerRole: HouseholdRole): Promise<HouseholdAccessMember[]> {
    const household = await this.households.findById(householdId);
    if (!household) {
      throw new NotFoundError("Household not found");
    }

    const memberships = await this.members.listByHousehold(householdId);
    const access: HouseholdAccessMember[] = [];
    for (const membership of memberships) {
      if (membership.user.isGuest) {
        access.push({
          userId: membership.userId,
          name: "",
          role: parseHouseholdRole(membership.role),
          isGuest: true,
          email: null,
          joinedAt: membership.createdAt.toISOString(),
          lastSeenAt: membership.user.lastSeenAt.toISOString(),
        });
        continue;
      }
      const tenant = await this.tenants.findByHouseholdAndUser(householdId, membership.userId);
      access.push({
        userId: membership.userId,
        name:
          tenant?.name ??
          (viewerRole === "guest" ? "" : displayNameFromEmail(membership.user.email)),
        role: parseHouseholdRole(membership.role),
        isGuest: false,
        email: viewerRole === "guest" ? null : membership.user.email,
        joinedAt: membership.createdAt.toISOString(),
        lastSeenAt: null,
      });
    }
    return access;
  }

  async acceptAsGuest(
    token: string,
    tenantId: string,
    existingUserId?: string,
  ): Promise<AcceptInviteResponse> {
    const invite = await this.requireOpenInvite(token);
    const tenant = await this.requireActiveMember(invite.householdId, tenantId);
    if (tenant.userId !== null) {
      throw new ConflictError("This member is already linked to an account");
    }
    await this.users.deleteExpiredGuests(new Date(Date.now() - GUEST_TTL_MS));
    const guest = await this.resolveGuestUser(invite.householdId, existingUserId);
    await this.ensureMembership(invite.householdId, guest.id, "guest");
    logProductEvent({ name: "guest_joined" });
    const sessionToken = await signToken(
      { userId: guest.id, sessionVersion: guest.sessionVersion },
      GUEST_TOKEN_EXPIRES_IN,
    );
    return { householdId: invite.householdId, token: sessionToken, tenantId: tenant.id };
  }

  async acceptAsMember(
    token: string,
    userId: string,
    tenantId: string,
  ): Promise<AcceptInviteResponse> {
    const invite = await this.requireOpenInvite(token);
    const user = await this.users.findById(userId);
    if (!user) {
      throw new NotFoundError("User not found");
    }
    if (user.isGuest) {
      throw new ValidationError("Create an account to link this member");
    }
    await this.assertRoom(invite.householdId, user.id);
    await claimTenantForUser(this.tenants, invite.householdId, tenantId, user.id);
    await this.ensureMembership(invite.householdId, user.id, "member");
    return { householdId: invite.householdId, token: null, tenantId };
  }

  async registerAndJoin(
    token: string,
    input: { email: string; password: string; tenantId?: string; name?: string },
  ): Promise<AcceptInviteResponse> {
    const invite = await this.requireOpenInvite(token);
    const existing = await this.users.findByEmail(input.email);
    if (existing) {
      throw new ConflictError("Email already registered");
    }
    await this.assertRoom(invite.householdId);
    const tenantId = await this.resolveJoinTenant(invite.householdId, input);
    const tenant = await this.requireActiveMember(invite.householdId, tenantId);
    if (tenant.userId !== null) {
      throw new ConflictError("This member is already linked to an account");
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const user = await this.users.createAccount({
      email: input.email.trim().toLowerCase(),
      passwordHash,
    });
    await claimTenantForUser(this.tenants, invite.householdId, tenant.id, user.id);
    await this.ensureMembership(invite.householdId, user.id, "member");
    logProductEvent({ name: "account_created", method: "invite" });
    const sessionToken = await signToken({
      userId: user.id,
      sessionVersion: user.sessionVersion,
    });
    return { householdId: invite.householdId, token: sessionToken, tenantId: tenant.id };
  }

  private async resolveJoinTenant(
    householdId: string,
    input: { tenantId?: string; name?: string },
  ): Promise<string> {
    if (Boolean(input.tenantId) === Boolean(input.name)) {
      throw new ValidationError("Choose an existing member or add a new name");
    }
    if (input.tenantId) {
      return input.tenantId;
    }

    const name = input.name?.trim() ?? "";
    if (name.length === 0) {
      throw new ValidationError("Choose an existing member or add a new name");
    }
    if (name === SOLO_SELF_NAME) {
      throw new ValidationError("Choose a name other people will recognize");
    }

    const household = await this.households.findById(householdId);
    if (!household) {
      throw new NotFoundError("Household not found");
    }

    const tenant = await this.tenants.create({
      name,
      email: generateMemberEmail(),
      householdId,
    });
    const activeCount = await this.tenants.countActiveByHousehold(householdId);
    if (household.type === "solo" && activeCount >= 2) {
      await this.households.updateById(householdId, { type: "shared" });
    }
    return tenant.id;
  }

  async upgradeGuest(
    userId: string,
    householdId: string,
    input: { email: string; password: string; tenantId?: string },
  ): Promise<AcceptInviteResponse> {
    const user = await this.users.findById(userId);
    if (!user || !user.isGuest) {
      throw new ValidationError("Only a guest visit can become an account");
    }
    if (isGuestExpired(user.lastSeenAt)) {
      throw new ValidationError("Guest visit expired");
    }
    const membership = await this.members.findByUserAndHousehold(userId, householdId);
    if (!membership || (membership.role !== "guest" && membership.role !== "admin")) {
      throw new ForbiddenError("Access denied to this household");
    }
    const existing = await this.users.findByEmail(input.email);
    if (existing) {
      throw new ConflictError("Email already registered");
    }
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const account = await this.users.promoteGuest(user.id, input.email.trim().toLowerCase(), passwordHash);

    if (membership.role === "admin") {
      const already = await this.tenants.findByHouseholdAndUser(householdId, user.id);
      if (!already && input.tenantId) {
        await claimTenantForUser(this.tenants, householdId, input.tenantId, user.id);
      }
      logProductEvent({ name: "guest_converted" });
      const sessionToken = await signToken({
        userId: account.id,
        sessionVersion: account.sessionVersion,
      });
      return { householdId, token: sessionToken, tenantId: already?.id ?? input.tenantId ?? "" };
    }

    if (!input.tenantId) {
      throw new ValidationError("Choose which member you are");
    }
    const tenant = await this.requireActiveMember(householdId, input.tenantId);
    if (tenant.userId !== null) {
      throw new ConflictError("This member is already linked to an account");
    }
    await claimTenantForUser(this.tenants, householdId, tenant.id, user.id);
    await this.members.updateRole(membership.id, "member");
    logProductEvent({ name: "guest_converted" });
    const sessionToken = await signToken({
      userId: account.id,
      sessionVersion: account.sessionVersion,
    });
    return { householdId, token: sessionToken, tenantId: tenant.id };
  }

  private async resolveGuestUser(householdId: string, existingUserId?: string): Promise<User> {
    if (existingUserId) {
      const user = await this.users.findById(existingUserId);
      if (user?.isGuest && !isGuestExpired(user.lastSeenAt)) {
        const membership = await this.members.findByUserAndHousehold(user.id, householdId);
        if (membership) {
          return user;
        }
      }
    }
    await this.assertRoom(householdId);
    return this.users.createGuest();
  }

  private async assertRoom(householdId: string, userId?: string): Promise<void> {
    if (userId && (await this.members.findByUserAndHousehold(userId, householdId))) {
      return;
    }
    if ((await this.members.countByHousehold(householdId)) >= MAX_HOUSEHOLD_ACCESS) {
      throw new ConflictError("This household is full");
    }
  }

  private async ensureMembership(
    householdId: string,
    userId: string,
    role: "member" | "guest",
  ): Promise<void> {
    const existing = await this.members.findByUserAndHousehold(userId, householdId);
    if (!existing) {
      await this.members.create({ userId, householdId, role });
    }
  }

  private async requireActiveMember(householdId: string, tenantId: string) {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant || tenant.householdId !== householdId || !tenant.active) {
      throw new NotFoundError("Member not found");
    }
    return tenant;
  }

  private async requireOpenInvite(token: string) {
    const invite = await this.invites.findByToken(token);
    if (!invite) {
      throw new NotFoundError("Invite not found");
    }
    if (invite.expiresAt.getTime() <= Date.now()) {
      throw new ValidationError("Invite has expired");
    }
    return invite;
  }
}

export const inviteService = new InviteService();
