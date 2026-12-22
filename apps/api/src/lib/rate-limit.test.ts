import { Hono, type Context } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooManyRequestsError } from "../errors/app.errors.js";
import type { RateLimitRepository } from "../repositories/rate-limit.repository.js";
import { clientIp } from "./client-ip.js";
import { enforceRateLimit, rateLimitKey } from "./rate-limit.js";

const rule = { name: "test", limit: 3, windowSeconds: 60 };

function counter() {
  const counts = new Map<string, number>();
  return {
    hit: vi.fn(async (key: string) => {
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return { count: counts.get(key)!, retryAfterSeconds: 42 };
    }),
    clear: vi.fn(),
    deleteExpired: vi.fn(),
  } as unknown as RateLimitRepository;
}

describe("enforceRateLimit", () => {
  const mode = process.env.DEPLOYMENT_MODE;

  beforeEach(() => {
    process.env.DEPLOYMENT_MODE = "cloud";
  });

  afterEach(() => {
    process.env.DEPLOYMENT_MODE = mode;
  });

  it("blocks after the limit, per subject", async () => {
    const repository = counter();
    for (let i = 0; i < 3; i += 1) {
      await enforceRateLimit(rule, "a", repository);
    }
    const blocked = await enforceRateLimit(rule, "a", repository).catch((error: unknown) => error);
    expect(blocked).toBeInstanceOf(TooManyRequestsError);
    expect((blocked as TooManyRequestsError).retryAfterSeconds).toBe(42);
    await expect(enforceRateLimit(rule, "b", repository)).resolves.toBeUndefined();
  });

  it("never stores a readable email or address", () => {
    expect(rateLimitKey(rule, "ada@example.com")).not.toContain("ada");
  });

  it("does nothing on a local install", async () => {
    process.env.DEPLOYMENT_MODE = "local";
    const repository = counter();
    await enforceRateLimit(rule, "a", repository);
    expect(repository.hit).not.toHaveBeenCalled();
  });
});

describe("clientIp", () => {
  const vercel = process.env.VERCEL;

  afterEach(() => {
    if (vercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = vercel;
    }
  });

  async function read(headers: Record<string, string>): Promise<string> {
    const app = new Hono();
    app.get("/", (c: Context) => c.text(clientIp(c)));
    return (await app.request("/", { headers })).text();
  }

  it("ignores a forged X-Forwarded-For on Vercel", async () => {
    process.env.VERCEL = "1";
    expect(
      await read({ "x-forwarded-for": "6.6.6.6", "x-vercel-forwarded-for": "203.0.113.7" }),
    ).toBe("203.0.113.7");
  });

  it("keeps only the entry our own proxy added elsewhere", async () => {
    delete process.env.VERCEL;
    expect(await read({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" })).toBe("203.0.113.7");
    expect(await read({})).toBe("unknown");
  });

  it("counts an IPv6 /64 as one address", async () => {
    delete process.env.VERCEL;
    const first = await read({ "x-forwarded-for": "2001:db8:1:2:aaaa::1" });
    const second = await read({ "x-forwarded-for": "2001:0db8:0001:0002:bbbb:0:0:9" });
    expect(first).toBe(second);
    expect(await read({ "x-forwarded-for": "2001:db8:1:3::1" })).not.toBe(first);
  });
});
