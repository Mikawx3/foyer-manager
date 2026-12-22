import type { HouseholdInvite } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { handlePrismaError } from "../lib/prisma-errors.js";

export class HouseholdInviteRepository {
  async create(data: {
    token: string;
    householdId: string;
    createdById: string;
    expiresAt: Date;
  }): Promise<HouseholdInvite> {
    try {
      return await prisma.householdInvite.create({ data });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  async listOpen(householdId: string, now: Date): Promise<HouseholdInvite[]> {
    return prisma.householdInvite.findMany({
      where: { householdId, expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
    });
  }

  /** False when the link is unknown in this household. */
  async delete(id: string, householdId: string): Promise<boolean> {
    const result = await prisma.householdInvite.deleteMany({ where: { id, householdId } });
    return result.count === 1;
  }

  async findByToken(token: string): Promise<HouseholdInvite | null> {
    return prisma.householdInvite.findUnique({ where: { token } });
  }
}

export const householdInviteRepository = new HouseholdInviteRepository();
