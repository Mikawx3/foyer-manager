import { ForbiddenError, NotFoundError } from "../errors/app.errors.js";
import { parseHouseholdRole } from "../lib/household-role.js";
import {
  householdMemberRepository,
  type HouseholdMemberRepository,
} from "../repositories/household-member.repository.js";
import { userRepository, type UserRepository } from "../repositories/user.repository.js";
import { bankService, type BankService } from "./bank.service.js";

/** Ends a person's access to a household. */
export class AccessService {
  constructor(
    private readonly members: HouseholdMemberRepository = householdMemberRepository,
    private readonly users: UserRepository = userRepository,
    private readonly bank: Pick<BankService, "closeConnections"> = bankService,
  ) {}

  /** The admin cuts someone's access from the "who can open this household" list. */
  async revoke(householdId: string, userId: string): Promise<void> {
    const membership = await this.members.findByUserAndHousehold(userId, householdId);
    if (!membership) {
      throw new NotFoundError("Member not found");
    }
    if (parseHouseholdRole(membership.role) === "admin") {
      throw new ForbiddenError("The admin's access cannot be removed");
    }
    await this.remove(householdId, userId);
  }

  /**
   * Follows the removal or archiving of a member. An admin keeps access: nobody
   * else could manage the household.
   */
  async revokeWithMember(householdId: string, userId: string | null): Promise<void> {
    if (!userId) {
      return;
    }
    const membership = await this.members.findByUserAndHousehold(userId, householdId);
    if (!membership || parseHouseholdRole(membership.role) === "admin") {
      return;
    }
    await this.remove(householdId, userId);
  }

  private async remove(householdId: string, userId: string): Promise<void> {
    await this.members.removeAccess(userId, householdId);
    await this.bank.closeConnections({ householdId, userId });
    await this.users.deleteGuestsWithoutMembership([userId]);
  }
}

export const accessService = new AccessService();
