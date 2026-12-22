import type { BankAccount, BankConnection, BankTransaction, Expense, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { numberToDecimal } from "../lib/decimal.js";
import type { MappedBankTransaction } from "../lib/bank-transactions.js";

export type BankConnectionWithAccounts = Prisma.BankConnectionGetPayload<{
  include: { accounts: true };
}>;

export type BankTransactionWithConnection = Prisma.BankTransactionGetPayload<{
  include: { account: { include: { connection: true } } };
}>;

export class BankRepository {
  async createPendingConnection(data: {
    householdId: string;
    userId: string;
    aspspName: string;
    aspspCountry: string;
  }): Promise<BankConnection> {
    return prisma.bankConnection.create({ data: { ...data, status: "pending" } });
  }

  async findConnection(id: string): Promise<BankConnectionWithAccounts | null> {
    return prisma.bankConnection.findUnique({ where: { id }, include: { accounts: true } });
  }

  async listConnections(householdId: string, userId: string): Promise<BankConnectionWithAccounts[]> {
    return prisma.bankConnection.findMany({
      where: { householdId, userId, status: { not: "pending" } },
      include: { accounts: { orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "asc" },
    });
  }

  async listActiveConnections(where: { householdId?: string; userId?: string } = {}) {
    return prisma.bankConnection.findMany({
      where: { ...where, status: "active", sessionId: { not: null } },
      include: { accounts: true },
    });
  }

  /** Every link, whatever its state. Used to close them. */
  async listAllConnections(where: { householdId: string; userId?: string }) {
    return prisma.bankConnection.findMany({
      where,
      select: { id: true, sessionId: true },
    });
  }

  /** Saves an authorised session and its accounts in one go. */
  async activateConnection(
    id: string,
    session: { sessionId: string; validUntil: Date; accounts: { uid: string; name: string | null; currency: string }[] },
  ): Promise<BankConnectionWithAccounts> {
    return prisma.$transaction(async (tx) => {
      await tx.bankConnection.update({
        where: { id },
        data: {
          sessionId: session.sessionId,
          validUntil: session.validUntil,
          status: "active",
          lastError: null,
        },
      });
      for (const account of session.accounts) {
        await tx.bankAccount.upsert({
          where: { connectionId_providerAccountId: { connectionId: id, providerAccountId: account.uid } },
          create: {
            connectionId: id,
            providerAccountId: account.uid,
            name: account.name,
            currency: account.currency,
          },
          update: { name: account.name, currency: account.currency },
        });
      }
      return tx.bankConnection.findUniqueOrThrow({ where: { id }, include: { accounts: true } });
    });
  }

  async markConnection(
    id: string,
    data: { status?: string; lastError?: string | null; lastSyncedAt?: Date },
  ): Promise<void> {
    await prisma.bankConnection.update({ where: { id }, data });
  }

  async deleteConnection(id: string): Promise<void> {
    await prisma.bankConnection.delete({ where: { id } });
  }

  /** Drops pending connections nobody finished (closed tab, refused consent). */
  async deleteStalePendingConnections(olderThan: Date): Promise<void> {
    await prisma.bankConnection.deleteMany({
      where: { status: "pending", createdAt: { lt: olderThan } },
    });
  }

  /** Inserts new lines and skips the ones already stored. Returns how many were new. */
  async insertTransactions(
    householdId: string,
    accountId: string,
    lines: MappedBankTransaction[],
  ): Promise<number> {
    if (lines.length === 0) {
      return 0;
    }
    const result = await prisma.bankTransaction.createMany({
      data: lines.map((line) => ({
        householdId,
        accountId,
        externalId: line.externalId,
        amount: numberToDecimal(line.amount),
        currency: line.currency,
        label: line.label,
        bookingDate: line.bookingDate,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }

  async listTransactions(
    householdId: string,
    userId: string,
    status: string,
  ): Promise<BankTransactionWithConnection[]> {
    return prisma.bankTransaction.findMany({
      where: { householdId, status, account: { connection: { userId } } },
      include: { account: { include: { connection: true } } },
      orderBy: [{ bookingDate: "desc" }, { createdAt: "desc" }],
      take: 200,
    });
  }

  async countPending(householdId: string, userId: string): Promise<number> {
    return prisma.bankTransaction.count({
      where: { householdId, status: "pending", account: { connection: { userId } } },
    });
  }

  async findTransaction(id: string): Promise<BankTransactionWithConnection | null> {
    return prisma.bankTransaction.findUnique({
      where: { id },
      include: { account: { include: { connection: true } } },
    });
  }

  /** Moves a pending line to a final state. False when someone else already did. */
  async resolvePending(
    id: string,
    data: { status: "imported" | "ignored" | "pending"; expenseId?: string | null },
    from: string = "pending",
  ): Promise<boolean> {
    const result = await prisma.bankTransaction.updateMany({
      where: { id, status: from },
      data,
    });
    return result.count === 1;
  }

  async findExpensesAround(
    householdId: string,
    from: Date,
    to: Date,
  ): Promise<Pick<Expense, "id" | "amount" | "description" | "date">[]> {
    return prisma.expense.findMany({
      where: { householdId, date: { gte: from, lte: to }, bankTransaction: null },
      select: { id: true, amount: true, description: true, date: true },
    });
  }
}

export type { BankAccount, BankConnection, BankTransaction };

export const bankRepository = new BankRepository();
