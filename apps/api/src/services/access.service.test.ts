import { describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError } from "../errors/app.errors.js";
import { AccessService } from "./access.service.js";

const householdId = "clh12345678901234567890123";

function build(role: string | null) {
  const members = {
    findByUserAndHousehold: vi.fn().mockResolvedValue(role ? { id: "mem-1", role } : null),
    removeAccess: vi.fn(),
  };
  const users = { deleteGuestsWithoutMembership: vi.fn() };
  const bank = { closeConnections: vi.fn() };
  return {
    service: new AccessService(members as never, users as never, bank),
    members,
    users,
    bank,
  };
}

describe("AccessService", () => {
  it("cuts the access, the bank link and the empty guest account", async () => {
    const { service, members, users, bank } = build("member");
    await service.revoke(householdId, "user-2");
    expect(members.removeAccess).toHaveBeenCalledWith("user-2", householdId);
    expect(bank.closeConnections).toHaveBeenCalledWith({ householdId, userId: "user-2" });
    expect(users.deleteGuestsWithoutMembership).toHaveBeenCalledWith(["user-2"]);
  });

  it("never removes the admin", async () => {
    const { service, members } = build("admin");
    await expect(service.revoke(householdId, "user-1")).rejects.toBeInstanceOf(ForbiddenError);
    await service.revokeWithMember(householdId, "user-1");
    expect(members.removeAccess).not.toHaveBeenCalled();
  });

  it("reports an unknown person", async () => {
    await expect(build(null).service.revoke(householdId, "nobody")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("does nothing for a member name without an account", async () => {
    const { service, members } = build("member");
    await service.revokeWithMember(householdId, null);
    expect(members.findByUserAndHousehold).not.toHaveBeenCalled();
  });
});
