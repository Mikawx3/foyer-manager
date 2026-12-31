-- Lets the person pick which accounts of a bank to follow, and links the lines a bank sends twice.

-- AlterTable
ALTER TABLE "BankAccount" ADD COLUMN "kind" TEXT,
ADD COLUMN "followed" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "BankTransaction" ADD COLUMN "duplicateOfId" TEXT;

-- CreateIndex
CREATE INDEX "BankTransaction_duplicateOfId_idx" ON "BankTransaction"("duplicateOfId");

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_duplicateOfId_fkey" FOREIGN KEY ("duplicateOfId") REFERENCES "BankTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
