-- Revocable sessions and attempt limits.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "resetAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "RateLimit_resetAt_idx" ON "RateLimit"("resetAt");

-- Accounts created from a guest visit through Google kept the guest role.
UPDATE "HouseholdMember" AS m
SET "role" = 'member'
FROM "User" AS u
WHERE u."id" = m."userId" AND m."role" = 'guest' AND u."isGuest" = false;
