import { prisma } from "../lib/prisma.js";

export interface RateLimitHit {
  count: number;
  /** Seconds until the window restarts. */
  retryAfterSeconds: number;
}

export class RateLimitRepository {
  /** Counts one attempt atomically: parallel requests cannot slip under the limit. */
  async hit(key: string, windowSeconds: number): Promise<RateLimitHit> {
    const rows = await prisma.$queryRaw<{ count: number; wait: number }[]>`
      INSERT INTO "RateLimit" ("key", "count", "resetAt")
      VALUES (${key}, 1, now() + ${windowSeconds}::int * interval '1 second')
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimit"."resetAt" <= now() THEN 1 ELSE "RateLimit"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimit"."resetAt" <= now() THEN EXCLUDED."resetAt" ELSE "RateLimit"."resetAt" END
      RETURNING "count", CEIL(EXTRACT(EPOCH FROM "resetAt" - now()))::int AS "wait"
    `;
    const row = rows[0];
    return { count: row?.count ?? 1, retryAfterSeconds: Math.max(1, row?.wait ?? windowSeconds) };
  }

  async clear(key: string): Promise<void> {
    await prisma.rateLimit.deleteMany({ where: { key } });
  }

  async deleteExpired(): Promise<void> {
    await prisma.rateLimit.deleteMany({ where: { resetAt: { lt: new Date() } } });
  }
}

export const rateLimitRepository = new RateLimitRepository();
