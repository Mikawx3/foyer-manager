-- Remembers bank lines already handled, across a reconnection.

-- CreateTable
CREATE TABLE "BankHandledLine" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "expenseId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankHandledLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BankHandledLine_expenseId_key" ON "BankHandledLine"("expenseId");

-- CreateIndex
CREATE INDEX "BankHandledLine_expiresAt_idx" ON "BankHandledLine"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "BankHandledLine_householdId_userId_fingerprint_key" ON "BankHandledLine"("householdId", "userId", "fingerprint");

-- AddForeignKey
ALTER TABLE "BankHandledLine" ADD CONSTRAINT "BankHandledLine_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankHandledLine" ADD CONSTRAINT "BankHandledLine_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankHandledLine" ADD CONSTRAINT "BankHandledLine_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

