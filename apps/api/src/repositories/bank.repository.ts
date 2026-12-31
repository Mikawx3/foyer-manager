import type { BankAccount, BankConnection, BankTransaction, Expense, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { decimalToNumber, numberToDecimal } from "../lib/decimal.js";
import { findDuplicateLines } from "../lib/bank-duplicates.js";
import { bankLineFingerprint, type MappedBankTransaction } from "../lib/bank-transactions.js";

export type BankConnectionWithAccounts = Prisma.BankConnectionGetPayload<{
  include: { accounts: true };
}>;

export type BankTransactionWithConnection = Prisma.BankTransactionGetPayload<{
  include: { account: { include: { connection: true } } };
}>;

type BankOwner = Pick<BankConnection, "householdId" | "userId" | "aspspName" | "aspspCountry">;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Lines offered to the person: neither handled, nor hidden behind their twin, nor unfollowed. */
const TO_REVIEW = {
  status: "pending",
  duplicateOfId: null,
  account: { followed: true },
} satisfies Prisma.BankTransactionWhereInput;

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
    session: {
      sessionId: string;
      validUntil: Date;
      accounts: { uid: string; name: string | null; kind: string | null; currency: string }[];
    },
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
            kind: account.kind,
            currency: account.currency,
          },
          update: { name: account.name, kind: account.kind, currency: account.currency },
        });
      }
      return tx.bankConnection.findUniqueOrThrow({ where: { id }, include: { accounts: true } });
    });
  }

  /**
   * Follows these accounts of a link and no other. The lines still waiting from the others go
   * away; those already added or ignored stay, so they are not offered again later.
   */
  async setFollowedAccounts(connectionId: string, accountIds: string[]): Promise<void> {
    await prisma.$transaction([
      prisma.bankAccount.updateMany({
        where: { connectionId, id: { in: accountIds } },
        data: { followed: true },
      }),
      prisma.bankAccount.updateMany({
        where: { connectionId, id: { notIn: accountIds } },
        data: { followed: false },
      }),
      this.pendingLinesOfUnfollowed(connectionId),
    ]);
  }

  /** Also used when a fetch fails before its account is followed. */
  async dropUnfollowedLines(connectionId: string): Promise<void> {
    await this.pendingLinesOfUnfollowed(connectionId);
  }

  private pendingLinesOfUnfollowed(connectionId: string) {
    return prisma.bankTransaction.deleteMany({
      where: { status: "pending", account: { connectionId, followed: false } },
    });
  }

  /** The recent lines of a link, latest first, whatever their state. */
  async listRecentLines(connectionId: string, since: Date): Promise<BankTransaction[]> {
    return prisma.bankTransaction.findMany({
      where: { bookingDate: { gte: since }, account: { connectionId } },
      orderBy: [{ bookingDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      take: 2000,
    });
  }

  /** Hides the lines the bank sent on two accounts of a link. Returns how many were hidden. */
  async hideDuplicateLines(connectionId: string, since: Date): Promise<number> {
    const lines = await prisma.bankTransaction.findMany({
      where: {
        bookingDate: { gte: since },
        account: { connectionId },
        OR: [{ status: { not: "pending" } }, { account: { followed: true } }],
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const duplicates = findDuplicateLines(
      lines.map((line) => ({
        ...line,
        amount: decimalToNumber(line.amount),
        handled: line.status !== "pending",
      })),
    );
    if (duplicates.length === 0) {
      return 0;
    }
    const results = await prisma.$transaction(
      duplicates.map(({ id, duplicateOfId }) =>
        prisma.bankTransaction.updateMany({
          where: { id, status: "pending", duplicateOfId: null },
          data: { duplicateOfId },
        }),
      ),
    );
    return results.reduce((total, result) => total + result.count, 0);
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
   * Moves the handled lines of a link to the memory, before the link goes away, with the lines
   * hidden behind them: the next link may only cover the other account. Lines older than `since`
   * are left out: a new link never fetches them again.
   */
  async rememberHandledLines(connection: BankConnection, since: Date, keepDays: number): Promise<void> {
    const handled = { in: ["imported", "ignored"] };
    await prisma.$transaction(async (tx) => {
      const lines = await tx.bankTransaction.findMany({
        where: {
          account: { connectionId: connection.id },
          OR: [{ status: handled }, { duplicateOf: { status: handled } }],
          bookingDate: { gte: since },
        },
        include: { duplicateOf: { select: { status: true } } },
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
        status: line.duplicateOf?.status ?? line.status,
        expenseId: line.expenseId,
        expiresAt: new Date(line.bookingDate.getTime() + keepDays * DAY_MS),
      }));
      await tx.bankHandledLine.deleteMany({
        where: { householdId, userId, fingerprint: { in: memory.map((item) => item.fingerprint) } },
      });
      await tx.bankHandledLine.createMany({ data: memory, skipDuplicates: true });
      const ids = lines.map((line) => line.id);
      await tx.bankTransaction.deleteMany({
        where: { OR: [{ id: { in: ids } }, { duplicateOfId: { in: ids } }] },
      });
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
        where: { account: { connectionId: ended.id }, status: "pending", duplicateOfId: null },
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
      where: {
        householdId,
        ...(status === "pending" ? TO_REVIEW : { status }),
        account: { ...(status === "pending" && TO_REVIEW.account), connection: { userId } },
      },
      include: { account: { include: { connection: true } } },
      orderBy: [{ bookingDate: "desc" }, { createdAt: "desc" }],
      take: 200,
    });
  }

  async countPending(householdId: string, userId: string): Promise<number> {
    return prisma.bankTransaction.count({
      where: { householdId, ...TO_REVIEW, account: { ...TO_REVIEW.account, connection: { userId } } },
    });
  }

  async findTransaction(id: string): Promise<BankTransactionWithConnection | null> {
    return prisma.bankTransaction.findUnique({
      where: { id },
      include: { account: { include: { connection: true } } },
    });
  }

  /**
   * Moves a pending line to a final state. False when someone else already did, or when the line
   * is hidden behind its twin.
   */
  async resolvePending(
    id: string,
    data: { status: "imported" | "ignored" | "pending"; expenseId?: string | null },
    from: string = "pending",
  ): Promise<boolean> {
    const result = await prisma.bankTransaction.updateMany({
      where: { id, status: from, duplicateOfId: null },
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
