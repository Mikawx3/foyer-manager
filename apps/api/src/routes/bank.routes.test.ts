import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../app.js";
import { loadUserAccess, type AuthContext } from "../lib/user-access.js";
import { bankService } from "../services/bank.service.js";

vi.mock("../lib/jwt.js", () => ({
  verifyToken: vi.fn(async () => ({ userId: "user-1" })),
  signToken: vi.fn(async () => "token"),
}));

vi.mock("../lib/user-access.js", () => ({ loadUserAccess: vi.fn() }));

vi.mock("../services/bank.service.js", () => ({
  bankService: { listConnections: vi.fn(async () => []) },
}));

const householdId = "clh12345678901234567890123";
const path = `/api/households/${householdId}/bank/connections`;
const headers = { Authorization: "Bearer test-token" };

function signedInAs(access: Partial<AuthContext>, role: "admin" | "member" | "guest") {
  vi.mocked(loadUserAccess).mockResolvedValue({
    userId: "user-1",
    isGuest: false,
    bankingAllowed: false,
    memberships: [{ householdId, role }],
    ...access,
  });
}

describe("bank access", () => {
  beforeAll(() => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    vi.stubEnv("DEPLOYMENT_MODE", "cloud");
    vi.stubEnv("ENABLE_BANKING_APP_ID", "test-app");
    vi.stubEnv(
      "ENABLE_BANKING_PRIVATE_KEY",
      privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    );
    vi.stubEnv("ENABLE_BANKING_REDIRECT_URL", "http://localhost/api/banking/callback");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("refuses an invited guest", async () => {
    signedInAs({ isGuest: true }, "guest");
    expect((await app.request(path, { headers })).status).toBe(403);
    expect(bankService.listConnections).not.toHaveBeenCalled();
  });

  it("refuses an account that is not on the list, even an admin", async () => {
    signedInAs({}, "admin");
    expect((await app.request(path, { headers })).status).toBe(403);
    expect(bankService.listConnections).not.toHaveBeenCalled();
  });

  it("opens to a listed account", async () => {
    signedInAs({ bankingAllowed: true }, "admin");
    expect((await app.request(path, { headers })).status).toBe(200);
    expect(bankService.listConnections).toHaveBeenCalledWith(householdId, "user-1");
  });
});
