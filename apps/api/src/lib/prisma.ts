import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

declare global {
  var prisma: PrismaClient | undefined;
}

/** `pg` lets `sslmode` in the URL override the `ssl` option below, and its meaning changes between versions. */
function withoutSslMode(connectionString: string): string {
  const url = new URL(connectionString);
  url.searchParams.delete("sslmode");
  return url.toString();
}

function createPrismaClient(): PrismaClient {
  if (process.env.VERCEL !== "1") {
    return new PrismaClient();
  }

  const connectionString = process.env.DATABASE_URL;
  if (connectionString === undefined || connectionString.length === 0) {
    throw new Error("DATABASE_URL is not configured");
  }

  const adapter = new PrismaPg({
    connectionString: withoutSslMode(connectionString),
    // Checks the database certificate, so nobody in between can pose as the database.
    ssl: { rejectUnauthorized: true },
  });
  return new PrismaClient({ adapter });
}

const prismaClient = globalThis.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.prisma = prismaClient;
}

export const prisma = prismaClient;
