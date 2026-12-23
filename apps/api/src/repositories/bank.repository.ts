import type { BankAccount, BankConnection, BankTransaction, Expense, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { decimalToNumber, numberToDecimal } from "../lib/decimal.js";
import { bankLineFingerprint, type MappedBankTransaction } from "../lib/bank-transactions.js";

export type BankConnectionWithAccounts = Prisma.BankConnectionGetPayload<{
  include: { accounts: true };
}>;

export type BankTransactionWithConnection = Prisma.BankTransactionGetPayload<{
  include: { account: { include: { connection: true } } };
}>;

type BankOwner = Pick<BankConnection, "householdId" | "userId" | "aspspName" | "aspspCountry">;

const DAY_MS = 24 * 60 * 60 * 1000;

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

  /**
   * Stores the lines not seen yet. Those already handled before a reconnection get their state
   * back. Returns how many new lines wait for review.
   */
  async insertTransactions(
    bank: BankOwner,
    accountId: string,
    lines: MappedBankTransaction[],
  ): Promise<number> {
    if (lines.length === 0) {
      return 0;
    }
    const { householdId, userId } = bank;
    const rows = lines.map((line) => ({
      fingerprint: bankLineFingerprint(bank, line),
      data: {
        householdId,
        accountId,
        externalId: line.externalId,
        amount: numberToDecimal(line.amount),
        currency: line.currency,
        label: line.label,
        bookingDate: line.bookingDate,
      },
    }));
    return prisma.$transaction(async (tx) => {
      const handled = await tx.bankHandledLine.findMany({
        where: { householdId, userId, fingerprint: { in: rows.map((row) => row.fingerprint) } },
      });
      const stateOf = new Map(handled.map((item) => [item.fingerprint, item]));
      if (handled.length > 0) {
        await tx.bankTransaction.createMany({
          data: rows.flatMap(({ fingerprint, data }) => {
            const state = stateOf.get(fingerprint);
            return state ? [{ ...data, status: state.status, expenseId: state.expenseId }] : [];
          }),
          skipDuplicates: true,
        });
        await tx.bankHandledLine.deleteMany({ where: { id: { in: handled.map((item) => item.id) } } });
      }
      const result = await tx.bankTransaction.createMany({
        data: rows.filter((row) => !stateOf.has(row.fingerprint)).map((row) => row.data),
        skipDuplicates: true,
      });
      return result.count;
    });
  }

  /** Ended links to the same bank by the same person, which a new link replaces. */
  async listEndedConnections(connection: BankConnection): Promise<BankConnection[]> {
    return prisma.bankConnection.findMany({
      where: {
        householdId: connection.householdId,
        userId: connection.userId,
        aspspName: connection.aspspName,
        aspspCountry: connection.aspspCountry,
        id: { not: connection.id },
        status: { notIn: ["pending", "active"] },
      },
    });
  }

  /**
   * Moves the handled lines of a link to the memory, before the link goes away. Lines older than
   * `since` are left out: a new link never fetches them again.
   */
  async rememberHandledLines(connection: BankConnection, since: Date, keepDays: number): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const lines = await tx.bankTransaction.findMany({
        where: {
          account: { connectionId: connection.id },
          status: { in: ["imported", "ignored"] },
          bookingDate: { gte: since },
        },
      });
      if (lines.length === 0) {
        return;
      }
      const { householdId, userId } = connection;
      const memory = lines.map((line) => ({
        householdId,
        userId,
        fingerprint: bankLineFingerprint(connection, {
          externalId: line.externalId,
          amount: decimalToNumber(line.amount),
          bookingDate: line.bookingDate,
        }),
        status: line.status,
        expenseId: line.expenseId,
        expiresAt: new Date(line.bookingDate.getTime() + keepDays * DAY_MS),
      }));
      await tx.bankHandledLine.deleteMany({
        where: { householdId, userId, fingerprint: { in: memory.map((item) => item.fingerprint) } },
      });
      await tx.bankHandledLine.createMany({ data: memory, skipDuplicates: true });
      await tx.bankTransaction.deleteMany({ where: { id: { in: lines.map((line) => line.id) } } });
    });
  }

  /**
   * Drops an ended link once its replacement works. Lines still waiting for review that the new
   * link did not fetch (too old, or from an account it does not cover) move to it.
   */
  async replaceEndedConnection(ended: BankConnection, replacement: BankConnectionWithAccounts): Promise<void> {
    const [account] = replacement.accounts;
    if (!account) {
      return;
    }
    await prisma.$transaction(async (tx) => {
      const waiting = await tx.bankTransaction.findMany({
        where: { account: { connectionId: ended.id }, status: "pending" },
      });
      const fetched = await tx.bankTransaction.findMany({
        where: {
          account: { connectionId: replacement.id },
          externalId: { in: waiting.map((line) => line.externalId) },
        },
      });
      const fingerprint = (line: BankTransaction) =>
        bankLineFingerprint(replacement, { ...line, amount: decimalToNumber(line.amount) });
      const known = new Set(fetched.map(fingerprint));
      const taken = new Set(
        fetched.filter((line) => line.accountId === account.id).map((line) => line.externalId),
      );
      const moved: string[] = [];
      for (const line of waiting) {
        if (!known.has(fingerprint(line)) && !taken.has(line.externalId)) {
          taken.add(line.externalId);
          moved.push(line.id);
        }
      }
      await tx.bankTransaction.updateMany({
        where: { id: { in: moved } },
        data: { accountId: account.id },
      });
      await tx.bankConnection.delete({ where: { id: ended.id } });
    });
  }

  async forgetHandledLines(where: { householdId: string; userId?: string }): Promise<void> {
    await prisma.bankHandledLine.deleteMany({ where });
  }

  async deleteExpiredHandledLines(now: Date): Promise<void> {
    await prisma.bankHandledLine.deleteMany({ where: { expiresAt: { lt: now } } });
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
