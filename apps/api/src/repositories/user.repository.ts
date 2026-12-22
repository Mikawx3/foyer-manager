import type { User } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { handlePrismaError } from "../lib/prisma-errors.js";
import { DEFAULT_CATEGORIES } from "../lib/default-categories.js";
import { categoryRepository } from "./category.repository.js";

function takeOverByGoogle(googleSub: string) {
  return { googleSub, password: null, sessionVersion: { increment: 1 } };
}

export class UserRepository {
  async findByEmail(email: string): Promise<User | null> {
    return prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
    });
  }

  async findByGoogleSub(googleSub: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { googleSub } });
  }

  async findById(id: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  async createAccount(data: {
    email: string;
    passwordHash: string;
  }): Promise<User> {
    try {
      return await prisma.user.create({
        data: {
          email: data.email,
          password: data.passwordHash,
          isGuest: false,
        },
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  async promoteGuest(id: string, email: string, passwordHash: string): Promise<User> {
    try {
      return await prisma.user.update({
        where: { id },
        data: {
          email,
          password: passwordHash,
          isGuest: false,
          sessionVersion: { increment: 1 },
        },
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  async promoteGuestWithGoogle(id: string, email: string, googleSub: string): Promise<User> {
    try {
      return await prisma.$transaction(async (tx) => {
        // An account is a member, not a guest, as with the email form.
        await tx.householdMember.updateMany({
          where: { userId: id, role: "guest" },
          data: { role: "member" },
        });
        return tx.user.update({
          where: { id },
          data: {
            email,
            googleSub,
            password: null,
            isGuest: false,
            sessionVersion: { increment: 1 },
          },
        });
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  /** Moves the guest's households onto an existing account, then deletes the guest user. */
  async adoptGuestHousehold(guestId: string, accountUserId: string, googleSub: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const account = await tx.user.findUnique({ where: { id: accountUserId } });
      if (!account || account.isGuest) {
        throw new Error("Account not found");
      }

      const memberships = await tx.householdMember.findMany({ where: { userId: guestId } });
      for (const membership of memberships) {
        const existing = await tx.householdMember.findUnique({
          where: {
            userId_householdId: {
              userId: accountUserId,
              householdId: membership.householdId,
            },
          },
        });
        if (!existing) {
          await tx.householdMember.update({
            where: { id: membership.id },
            data: {
              userId: accountUserId,
              role: membership.role === "guest" ? "member" : membership.role,
            },
          });
          continue;
        }
        if (membership.role === "admin" && existing.role !== "admin") {
          await tx.householdMember.update({
            where: { id: existing.id },
            data: { role: "admin" },
          });
        }
        await tx.householdMember.delete({ where: { id: membership.id } });
      }

      const guestTenants = await tx.tenant.findMany({ where: { userId: guestId } });
      for (const tenant of guestTenants) {
        const taken = await tx.tenant.findFirst({
          where: { householdId: tenant.householdId, userId: accountUserId },
        });
        if (!taken) {
          await tx.tenant.update({
            where: { id: tenant.id },
            data: { userId: accountUserId },
          });
        }
      }

      if (!account.googleSub) {
        await tx.user.update({
          where: { id: accountUserId },
          data: takeOverByGoogle(googleSub),
        });
        await tx.householdInvite.deleteMany({ where: { createdById: accountUserId } });
      }

      await tx.householdInvite.updateMany({
        where: { createdById: guestId },
        data: { createdById: accountUserId },
      });

      await tx.user.delete({ where: { id: guestId } });
    });
  }

  async deleteGuestsWithoutMembership(ids: string[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    await prisma.user.deleteMany({
      where: {
        id: { in: ids },
        isGuest: true,
        memberships: { none: {} },
      },
    });
  }

  /** Signs the user out on every device. */
  async endSessions(id: string): Promise<void> {
    await prisma.user.update({
      where: { id },
      data: { sessionVersion: { increment: 1 } },
    });
  }

  async touchLastSeen(id: string, seenAt = new Date()): Promise<void> {
    await prisma.user.update({
      where: { id },
      data: { lastSeenAt: seenAt },
    });
  }

  async deleteExpiredGuests(olderThan: Date): Promise<void> {
    await prisma.user.deleteMany({
      where: {
        isGuest: true,
        lastSeenAt: { lt: olderThan },
      },
    });
  }

  async createGuest(): Promise<User> {
    try {
      return await prisma.user.create({
        data: {
          email: `guest+${randomUUID()}@guests.foyer.invalid`,
          password: null,
          isGuest: true,
        },
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  /**
   * Links Google to an account created with a password. Nobody proved they owned the
   * email then, and Google just did: the password, the sessions and the invite links
   * from before stop working.
   */
  async linkGoogleSub(id: string, googleSub: string): Promise<User> {
    try {
      return await prisma.$transaction(async (tx) => {
        await tx.householdInvite.deleteMany({ where: { createdById: id } });
        return tx.user.update({ where: { id }, data: takeOverByGoogle(googleSub) });
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  async createWithHousehold(data: {
    email: string;
    passwordHash: string | null;
    googleSub?: string | null;
    householdName: string;
  }): Promise<{ user: User; householdId: string }> {
    try {
      return await prisma.$transaction(async (tx) => {
        const household = await tx.household.create({
          data: {
            name: data.householdName,
            type: "shared",
            settlementPeriod: "monthly",
          },
        });

        await categoryRepository.createManyForHousehold(
          household.id,
          DEFAULT_CATEGORIES,
          tx,
        );

        const user = await tx.user.create({
          data: {
            email: data.email,
            password: data.passwordHash,
            googleSub: data.googleSub ?? null,
            isGuest: false,
          },
        });

        await tx.householdMember.create({
          data: {
            userId: user.id,
            householdId: household.id,
            role: "admin",
          },
        });

        return { user, householdId: household.id };
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }
}

export const userRepository = new UserRepository();
