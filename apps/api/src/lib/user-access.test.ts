import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "../errors/app.errors.js";
import type { HouseholdMemberRepository } from "../repositories/household-member.repository.js";
import type { UserRepository } from "../repositories/user.repository.js";
import { signToken, verifyToken } from "./jwt.js";
import { loadUserAccess } from "./user-access.js";

const user = {
  id: "user-1",
  email: "ada@example.com",
  googleSub: "google-sub",
  isGuest: false,
  sessionVersion: 0,
  lastSeenAt: new Date(),
};

function repositories(overrides: Partial<typeof user> = {}) {
  return [
    { findById: vi.fn().mockResolvedValue({ ...user, ...overrides }) } as unknown as UserRepository,
    { listByUser: vi.fn().mockResolvedValue([]) } as unknown as HouseholdMemberRepository,
  ] as const;
}

describe("loadUserAccess", () => {
  const secret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = "test-secret-for-user-access-0123456789";
  });

  afterEach(() => {
    process.env.JWT_SECRET = secret;
    delete process.env.BANKING_ALLOWED_EMAILS;
  });

  it("accepts a token from before session versions existed", async () => {
    await expect(loadUserAccess({ userId: "user-1" }, ...repositories())).resolves.toMatchObject({
      userId: "user-1",
    });
  });

  it("rejects a token issued before the sessions were ended", async () => {
    const session = await verifyToken(await signToken({ userId: "user-1", sessionVersion: 0 }));
    await expect(
      loadUserAccess(session, ...repositories({ sessionVersion: 1 })),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("opens banking to listed Google accounts only", async () => {
    const allowed = async (overrides: Partial<typeof user> = {}) =>
      (await loadUserAccess({ userId: "user-1", sessionVersion: 0 }, ...repositories(overrides)))
        .bankingAllowed;

    expect(await allowed()).toBe(false);
    process.env.BANKING_ALLOWED_EMAILS = "bob@example.com, Ada@Example.com";
    expect(await allowed()).toBe(true);
    expect(await allowed({ googleSub: null as never })).toBe(false);
    expect(await allowed({ email: "eve@example.com" })).toBe(false);
  });
});
