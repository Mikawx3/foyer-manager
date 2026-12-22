import { generateKeyPairSync } from "node:crypto";
import { decodeProtectedHeader, jwtVerify } from "jose";
import { describe, expect, it, vi } from "vitest";
import { signBankState, verifyBankState } from "./bank-state.js";
import { EnableBankingClient, EnableBankingError, readEnableBankingConfig } from "./enable-banking.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

describe("readEnableBankingConfig", () => {
  it("is null until every setting is present", () => {
    expect(readEnableBankingConfig({})).toBeNull();
    expect(readEnableBankingConfig({ ENABLE_BANKING_APP_ID: "app" })).toBeNull();
  });

  it("accepts the key as PEM with escaped newlines or as base64", () => {
    const base = { ENABLE_BANKING_APP_ID: "app", ENABLE_BANKING_REDIRECT_URL: "https://x/cb" };
    const escaped = readEnableBankingConfig({
      ...base,
      ENABLE_BANKING_PRIVATE_KEY: pem.replace(/\n/g, "\\n"),
    });
    const encoded = readEnableBankingConfig({
      ...base,
      ENABLE_BANKING_PRIVATE_KEY: Buffer.from(pem).toString("base64"),
    });
    expect(escaped?.privateKey.asymmetricKeyType).toBe("rsa");
    expect(encoded?.privateKey.asymmetricKeyType).toBe("rsa");
  });
});

describe("EnableBankingClient", () => {
  const config = readEnableBankingConfig({
    ENABLE_BANKING_APP_ID: "app-123",
    ENABLE_BANKING_PRIVATE_KEY: pem,
    ENABLE_BANKING_REDIRECT_URL: "https://allotwe.test/api/banking/callback",
  });
  if (!config) {
    throw new Error("config expected");
  }

  it("signs requests with an RS256 token for the application", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ url: "https://bank.test/consent" }), { status: 200 }),
    );
    const client = new EnableBankingClient(config, fetchMock);
    const result = await client.startAuthorization({
      aspspName: "Boursorama",
      country: "FR",
      state: "s",
      validUntil: new Date("2027-01-01T00:00:00.000Z"),
    });
    expect(result.url).toBe("https://bank.test/consent");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.enablebanking.com/auth");
    expect(JSON.parse(String(init.body))).toMatchObject({
      aspsp: { name: "Boursorama", country: "FR" },
      redirect_url: "https://allotwe.test/api/banking/callback",
      psu_type: "personal",
      access: { valid_until: "2027-01-01T00:00:00.000Z" },
    });
    const token = String((init.headers as Record<string, string>).Authorization).replace("Bearer ", "");
    expect(decodeProtectedHeader(token)).toMatchObject({ alg: "RS256", kid: "app-123", typ: "JWT" });
    const { payload } = await jwtVerify(token, publicKey, {
      issuer: "enablebanking.com",
      audience: "api.enablebanking.com",
    });
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBeLessThanOrEqual(86400);
  });

  it("turns API errors into EnableBankingError with the provider code", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "Session expired", error: "EXPIRED_SESSION" }), {
        status: 401,
      }),
    );
    const client = new EnableBankingClient(config, fetchMock);
    const error = await client.getTransactions("acc", "2026-12-01").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EnableBankingError);
    expect((error as EnableBankingError).sessionEnded).toBe(true);
  });
});

describe("bank state", () => {
  it("round-trips the connection id and rejects tampering", async () => {
    process.env.JWT_SECRET = "test-secret-for-bank-state-0123456789";
    const state = await signBankState("conn-1");
    await expect(verifyBankState(state)).resolves.toBe("conn-1");
    await expect(verifyBankState(`${state}x`)).rejects.toThrow();
  });
});
