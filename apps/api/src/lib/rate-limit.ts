import { createHmac } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import { TooManyRequestsError } from "../errors/app.errors.js";
import {
  rateLimitRepository,
  type RateLimitRepository,
} from "../repositories/rate-limit.repository.js";
import { clientIp } from "./client-ip.js";
import { isLocalDeployment } from "./deployment.js";

export interface RateLimitRule {
  name: string;
  limit: number;
  windowSeconds: number;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;

export const RATE_LIMITS = {
  /** One address against one account. */
  loginPair: { name: "login-pair", limit: 10, windowSeconds: 15 * MINUTE },
  /** One account from anywhere. High, so a stranger cannot easily lock someone out. */
  loginEmail: { name: "login-email", limit: 100, windowSeconds: HOUR },
  loginIp: { name: "login-ip", limit: 60, windowSeconds: 15 * MINUTE },
  googleIp: { name: "google-ip", limit: 60, windowSeconds: 15 * MINUTE },
  /** Shared by every way to create a password account. */
  signupIp: { name: "signup-ip", limit: 10, windowSeconds: HOUR },
  guestIp: { name: "guest-ip", limit: 20, windowSeconds: HOUR },
  signupStartedIp: { name: "signup-started-ip", limit: 60, windowSeconds: HOUR },
  inviteIp: { name: "invite-ip", limit: 120, windowSeconds: 15 * MINUTE },
  bankUser: { name: "bank-user", limit: 30, windowSeconds: HOUR },
} as const satisfies Record<string, RateLimitRule>;

/** Keys are keyed hashes: the table never holds a readable email or IP address. */
export function rateLimitKey(rule: RateLimitRule, subject: string): string {
  const digest = createHmac("sha256", process.env.JWT_SECRET ?? "")
    .update(`${rule.name}:${subject}`)
    .digest("base64url");
  return `${rule.name}:${digest}`;
}

export async function enforceRateLimit(
  rule: RateLimitRule,
  subject: string,
  repository: RateLimitRepository = rateLimitRepository,
): Promise<void> {
  if (isLocalDeployment()) {
    return;
  }
  const hit = await repository.hit(rateLimitKey(rule, subject), rule.windowSeconds);
  if (hit.count > rule.limit) {
    throw new TooManyRequestsError(hit.retryAfterSeconds);
  }
  // Housekeeping without a dedicated job.
  if (Math.random() < 0.01) {
    await repository.deleteExpired();
  }
}

export async function clearRateLimit(
  rule: RateLimitRule,
  subject: string,
  repository: RateLimitRepository = rateLimitRepository,
): Promise<void> {
  if (!isLocalDeployment()) {
    await repository.clear(rateLimitKey(rule, subject));
  }
}

export function limitByIp(rule: RateLimitRule): MiddlewareHandler {
  return async (c: Context, next) => {
    await enforceRateLimit(rule, clientIp(c));
    await next();
  };
}
