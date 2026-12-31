import type {
  BankAccountPreview,
  BankAccountSummary,
  BankConnection,
  BankInstitution,
  BankSyncResult,
  BankTransaction,
  BankTransactionStatus,
  CompleteBankConnectionResponse,
  Expense,
} from "@foyer/types";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../errors/app.errors.js";
import { bankAccountKind, bankAccountName } from "../lib/bank-accounts.js";
import { DUPLICATE_WINDOW_DAYS } from "../lib/bank-duplicates.js";
import { signBankState, verifyBankState } from "../lib/bank-state.js";
import { isoDay, mapBankTransaction } from "../lib/bank-transactions.js";
import { decimalToNumber } from "../lib/decimal.js";
import {
  EnableBankingError,
  getEnableBankingClient,
  type EbAspsp,
  type EnableBankingClient,
} from "../lib/enable-banking.js";
import { logProductEvent } from "../lib/product-event.js";
import {
  bankRepository,
  type BankConnectionWithAccounts,
  type BankRepository,
  type BankTransactionWithConnection,
} from "../repositories/bank.repository.js";
import { tenantRepository, type TenantRepository } from "../repositories/tenant.repository.js";
import type { CreateExpenseInput } from "../validators/expense.validator.js";
import { expenseService, type ExpenseService } from "./expense.service.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** PSD2 consents last at most 180 days; banks may allow less. */
const MAX_CONSENT_MS = 180 * DAY_MS;
const FIRST_SYNC_DAYS = 30;
/** A bank line can come back for this long after its date, if the bank is connected again. */
const HANDLED_MEMORY_DAYS = FIRST_SYNC_DAYS + 1;
/** Banks book card payments a few days late: look back a little on each sync. */
const SYNC_OVERLAP_DAYS = 5;
const MAX_PAGES_PER_ACCOUNT = 20;
const INSTITUTIONS_CACHE_MS = 12 * 60 * 60 * 1000;
const PENDING_CONNECTION_TTL_MS = DAY_MS;
const MATCH_WINDOW_DAYS = 4;

type Clock = () => Date;

function toAccountDto(account: BankConnectionWithAccounts["accounts"][number]): BankAccountSummary {
  return {
    id: account.id,
    name: account.name,
    kind: bankAccountKind(account.kind),
    currency: account.currency,
    followed: account.followed,
  };
}

function toConnectionDto(connection: BankConnectionWithAccounts): BankConnection {
  return {
    id: connection.id,
    householdId: connection.householdId,
    aspspName: connection.aspspName,
    aspspCountry: connection.aspspCountry,
    status: connection.status as BankConnection["status"],
    validUntil: connection.validUntil?.toISOString() ?? null,
    lastSyncedAt: connection.lastSyncedAt?.toISOString() ?? null,
    lastError: connection.lastError,
    createdAt: connection.createdAt.toISOString(),
    accounts: connection.accounts.map(toAccountDto),
  };
}

/** Says why a link failed, for the server logs. Codes only: messages may hold personal data. */
function logConnectionFailure(step: "bank" | "session" | "save", cause: unknown): void {
  let reason = "unknown";
  if (cause instanceof EnableBankingError) {
    reason = cause.code ?? `HTTP ${cause.status}`;
  } else if (cause instanceof Error) {
    const { code } = cause as { code?: unknown };
    reason = typeof code === "string" ? code : cause.name;
  } else if (typeof cause === "string" && /^[a-z_]{1,40}$/i.test(cause)) {
    reason = cause;
  }
  console.error(JSON.stringify({ kind: "bank_connection_failed", step, reason }));
}

export class BankService {
  private institutionsCache = new Map<string, { at: number; items: EbAspsp[] }>();

  constructor(
    private readonly repo: BankRepository = bankRepository,
    private readonly expenses: ExpenseService = expenseService,
    private readonly tenants: TenantRepository = tenantRepository,
    private readonly clientFactory: () => EnableBankingClient | null = getEnableBankingClient,
    private readonly now: Clock = () => new Date(),
  ) {}

  private client(): EnableBankingClient {
    const client = this.clientFactory();
    if (!client) {
      throw new NotFoundError("Bank connections are not available on this server");
    }
    return client;
  }

  private async aspsps(country: string): Promise<EbAspsp[]> {
    const key = country.toUpperCase();
    const cached = this.institutionsCache.get(key);
    if (cached && Date.now() - cached.at < INSTITUTIONS_CACHE_MS) {
      return cached.items;
    }
    const items = await this.client().listAspsps(key);
    this.institutionsCache.set(key, { at: Date.now(), items });
    return items;
  }

  async listInstitutions(country: string): Promise<BankInstitution[]> {
    const items = await this.aspsps(country);
    return items
      .map((item) => ({ name: item.name, country: item.country, logo: item.logo ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }

  async listConnections(householdId: string, userId: string): Promise<BankConnection[]> {
    const connections = await this.repo.listConnections(householdId, userId);
    return connections.map(toConnectionDto);
  }

  /** Creates a pending link and returns the bank's consent page. */
  async startConnection(
    householdId: string,
    userId: string,
    input: { aspspName: string; country: string; language?: string },
  ): Promise<{ url: string }> {
    const country = input.country.toUpperCase();
    const aspsp = (await this.aspsps(country)).find(
      (item) => item.name === input.aspspName && item.country === country,
    );
    if (!aspsp) {
      throw new ValidationError("Unknown bank");
    }
    await this.repo.deleteStalePendingConnections(
      new Date(this.now().getTime() - PENDING_CONNECTION_TTL_MS),
    );
    const connection = await this.repo.createPendingConnection({
      householdId,
      userId,
      aspspName: aspsp.name,
      aspspCountry: country,
    });
    const bankMaxMs = (aspsp.maximum_consent_validity ?? 0) * 1000;
    const validityMs = bankMaxMs > 0 ? Math.min(bankMaxMs, MAX_CONSENT_MS) : MAX_CONSENT_MS;
    // A minute of margin: the bank rejects a date past its own maximum.
    const validUntil = new Date(this.now().getTime() + validityMs - 60_000);
    try {
      return await this.client().startAuthorization({
        aspspName: aspsp.name,
        country,
        state: await signBankState(connection.id),
        validUntil,
        language: input.language,
      });
    } catch (error) {
      await this.repo.deleteConnection(connection.id);
      throw error;
    }
  }

  /**
   * Finishes a link after the bank's consent page. Only the person who started it may
   * finish it: otherwise someone could send their own bank link to a victim and receive
   * the victim's payments.
   */
  async completeConnection(
    userId: string,
    params: { state?: string; code?: string; error?: string },
  ): Promise<CompleteBankConnectionResponse> {
    let connectionId: string;
    try {
      connectionId = await verifyBankState(params.state ?? "");
    } catch {
      return { householdId: null, outcome: "failed" };
    }
    const connection = await this.repo.findConnection(connectionId);
    if (!connection || connection.userId !== userId) {
      return { householdId: null, outcome: "failed" };
    }
    if (connection.status !== "pending") {
      return { householdId: connection.householdId, outcome: "failed" };
    }
    if (params.error || !params.code) {
      await this.repo.deleteConnection(connection.id);
      if (params.error === "access_denied") {
        return { householdId: connection.householdId, outcome: "cancelled" };
      }
      logConnectionFailure("bank", params.error ?? "missing_code");
      return { householdId: connection.householdId, outcome: "failed" };
    }
    let sessionId: string | null = null;
    try {
      const session = await this.client().createSession(params.code);
      sessionId = session.session_id;
      const accounts = session.accounts.flatMap((account) =>
        account.uid
          ? [
              {
                uid: account.uid,
                name: bankAccountName(account),
                kind: account.cash_account_type ?? null,
                currency: account.currency,
              },
            ]
          : [],
      );
      const active = await this.repo.activateConnection(connection.id, {
        sessionId: session.session_id,
        validUntil: new Date(session.access.valid_until),
        accounts,
      });
      logProductEvent({
        name: "bank_connected",
        accounts: accounts.length,
        skippedAccounts: session.accounts.length - accounts.length,
      });
      await this.syncConnection(active);
      return {
        householdId: connection.householdId,
        outcome: "connected",
        ...(active.accounts.length > 1 && { chooseAccountsOf: active.id }),
      };
    } catch (error) {
      logConnectionFailure(sessionId ? "save" : "session", error);
      await this.closeSession(sessionId);
      await this.repo.deleteConnection(connection.id).catch(() => undefined);
      return { householdId: connection.householdId, outcome: "failed" };
    }
  }

  /** Ends the consent at the provider, then forgets the link and its unhandled lines. */
  async closeConnections(where: { householdId: string; userId?: string }): Promise<void> {
    for (const connection of await this.repo.listAllConnections(where)) {
      await this.closeSession(connection.sessionId);
      await this.repo.deleteConnection(connection.id);
    }
    await this.repo.forgetHandledLines(where);
  }

  /** Best effort, tried twice: a provider outage must not keep the link alive on our side. */
  private async closeSession(sessionId: string | null): Promise<void> {
    const client = sessionId ? this.clientFactory() : null;
    if (!sessionId || !client) {
      return;
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await client.deleteSession(sessionId);
        return;
      } catch (error) {
        if (error instanceof EnableBankingError && error.sessionEnded) {
          return;
        }
      }
    }
    console.error("Bank consent could not be closed at the provider");
  }

  async disconnect(
    householdId: string,
    userId: string,
    connectionId: string,
    isAdmin: boolean,
  ): Promise<void> {
    const connection = await this.repo.findConnection(connectionId);
    if (!connection || connection.householdId !== householdId) {
      throw new NotFoundError("Bank connection not found");
    }
    if (connection.userId !== userId && !isAdmin) {
      throw new ForbiddenError("Only the person who connected this bank can remove it");
    }
    await this.closeSession(connection.sessionId);
    await this.repo.rememberHandledLines(connection, this.firstSyncStart(), HANDLED_MEMORY_DAYS);
    await this.repo.deleteConnection(connection.id);
  }

  /** A link of this person that still works. */
  private async requireActiveConnection(
    householdId: string,
    userId: string,
    connectionId: string,
  ): Promise<BankConnectionWithAccounts> {
    const connection = await this.repo.findConnection(connectionId);
    if (
      !connection ||
      connection.householdId !== householdId ||
      connection.userId !== userId ||
      connection.status !== "active"
    ) {
      throw new NotFoundError("Bank connection not found");
    }
    return connection;
  }

  /** The accounts of a link with their recent payments, to choose which ones to follow. */
  async previewAccounts(
    householdId: string,
    userId: string,
    connectionId: string,
  ): Promise<BankAccountPreview[]> {
    const connection = await this.requireActiveConnection(householdId, userId, connectionId);
    const lines = await this.repo.listRecentLines(connection.id, this.firstSyncStart());
    return connection.accounts.map((account) => ({
      ...toAccountDto(account),
      lines: account.followed
        ? lines
            .filter((line) => line.accountId === account.id)
            .map((line) => ({
              id: line.id,
              label: line.label,
              amount: decimalToNumber(line.amount),
              currency: line.currency,
              bookingDate: line.bookingDate.toISOString(),
              handled: line.status !== "pending",
              sameAs: line.duplicateOfId,
            }))
        : [],
    }));
  }

  /** Follows these accounts of a link and no other. */
  async followAccounts(
    householdId: string,
    userId: string,
    connectionId: string,
    accountIds: string[],
  ): Promise<void> {
    const connection = await this.requireActiveConnection(householdId, userId, connectionId);
    const chosen = connection.accounts.filter((account) => accountIds.includes(account.id));
    if (chosen.length !== new Set(accountIds).size) {
      throw new ValidationError("Unknown bank account");
    }
    const since = this.firstSyncStart();
    try {
      // Fetched before being followed: if the bank does not answer, nothing changes.
      for (const account of chosen.filter((item) => !item.followed)) {
        await this.fetchAccount(connection, account, isoDay(since));
      }
    } catch (error) {
      await this.repo.dropUnfollowedLines(connection.id);
      await this.recordFailure(connection, error);
      throw new ConflictError("The bank did not answer. Try again later");
    }
    await this.repo.setFollowedAccounts(
      connection.id,
      chosen.map((account) => account.id),
    );
    await this.hideDuplicates(connection);
  }

  async syncForUser(householdId: string, userId: string): Promise<BankSyncResult> {
    const connections = await this.repo.listActiveConnections({ householdId, userId });
    return this.syncMany(connections);
  }

  /** Daily background refresh of every active link. */
  async syncAll(): Promise<BankSyncResult> {
    await this.repo.deleteStalePendingConnections(
      new Date(this.now().getTime() - PENDING_CONNECTION_TTL_MS),
    );
    await this.repo.deleteExpiredHandledLines(this.now());
    const connections = await this.repo.listActiveConnections();
    return this.syncMany(connections);
  }

  /** Start of the first day a new link fetches. */
  private firstSyncStart(): Date {
    return new Date(isoDay(new Date(this.now().getTime() - FIRST_SYNC_DAYS * DAY_MS)));
  }

  private async syncMany(connections: BankConnectionWithAccounts[]): Promise<BankSyncResult> {
    let newTransactions = 0;
    for (const connection of connections) {
      newTransactions += await this.syncConnection(connection);
    }
    return { connections: connections.length, newTransactions };
  }

  /** Stores the booked debits of one account since a day. Returns how many lines were new. */
  private async fetchAccount(
    connection: BankConnectionWithAccounts,
    account: BankConnectionWithAccounts["accounts"][number],
    dateFrom: string,
  ): Promise<number> {
    let inserted = 0;
    let continuationKey: string | undefined;
    for (let page = 0; page < MAX_PAGES_PER_ACCOUNT; page += 1) {
      const result = await this.client().getTransactions(
        account.providerAccountId,
        dateFrom,
        continuationKey,
      );
      const lines = result.transactions.map(mapBankTransaction).filter((line) => line !== null);
      inserted += await this.repo.insertTransactions(connection, account.id, lines);
      continuationKey = result.continuation_key ?? undefined;
      if (!continuationKey) {
        break;
      }
    }
    return inserted;
  }

  /**
   * Looks back 30 days and a little more, not only at the lines just fetched: the
   * twin of a line may have been booked, and fetched, earlier.
   */
  private async hideDuplicates(connection: BankConnectionWithAccounts): Promise<number> {
    if (connection.accounts.length < 2) {
      return 0;
    }
    return this.repo.hideDuplicateLines(
      connection.id,
      new Date(this.firstSyncStart().getTime() - DUPLICATE_WINDOW_DAYS * DAY_MS),
    );
  }

  private async recordFailure(connection: BankConnectionWithAccounts, error: unknown): Promise<void> {
    if (error instanceof EnableBankingError && error.sessionEnded) {
      await this.repo.markConnection(connection.id, { status: "expired", lastError: error.code });
      return;
    }
    const message =
      error instanceof EnableBankingError ? (error.code ?? `HTTP ${error.status}`) : "Sync failed";
    await this.repo.markConnection(connection.id, { lastError: message });
  }

  /** Fetches recent booked debits for each account followed. Returns how many lines were new. */
  async syncConnection(connection: BankConnectionWithAccounts): Promise<number> {
    const now = this.now();
    if (!connection.sessionId) {
      return 0;
    }
    if (connection.validUntil && connection.validUntil.getTime() <= now.getTime()) {
      await this.repo.markConnection(connection.id, { status: "expired" });
      return 0;
    }
    const since = connection.lastSyncedAt
      ? new Date(connection.lastSyncedAt.getTime() - SYNC_OVERLAP_DAYS * DAY_MS)
      : this.firstSyncStart();
    const dateFrom = isoDay(since);
    let inserted = 0;
    try {
      // A new link takes over from the ended ones, unless the bank gave it no account.
      const replaces = !connection.lastSyncedAt && connection.accounts.length > 0;
      const ended = replaces ? await this.repo.listEndedConnections(connection) : [];
      for (const old of ended) {
        await this.repo.rememberHandledLines(old, since, HANDLED_MEMORY_DAYS);
      }
      for (const account of connection.accounts.filter((item) => item.followed)) {
        inserted += await this.fetchAccount(connection, account, dateFrom);
        inserted -= await this.hideDuplicates(connection);
      }
      for (const old of ended) {
        await this.repo.replaceEndedConnection(old, connection);
      }
      if (ended.length > 0) {
        await this.hideDuplicates(connection);
      }
      await this.repo.markConnection(connection.id, { lastSyncedAt: now, lastError: null });
    } catch (error) {
      await this.recordFailure(connection, error);
    }
    return Math.max(0, inserted);
  }

  async listTransactions(
    householdId: string,
    userId: string,
    status: BankTransactionStatus,
  ): Promise<BankTransaction[]> {
    const rows = await this.repo.listTransactions(householdId, userId, status);
    const owner = await this.tenants.findByHouseholdAndUser(householdId, userId);
    const matches = status === "pending" ? await this.findMatches(householdId, rows) : new Map();
    return rows.map((row) => ({
      id: row.id,
      householdId: row.householdId,
      connectionId: row.account.connectionId,
      aspspName: row.account.connection.aspspName,
      amount: decimalToNumber(row.amount),
      currency: row.currency,
      label: row.label,
      bookingDate: row.bookingDate.toISOString(),
      status: row.status as BankTransactionStatus,
      expenseId: row.expenseId,
      ownerTenantId: owner?.id ?? null,
      possibleMatch: matches.get(row.id) ?? null,
    }));
  }

  async countPending(householdId: string, userId: string): Promise<number> {
    return this.repo.countPending(householdId, userId);
  }

  /**
   * Flags lines that look already recorded (same amount within a few days),
   * typically a recurring expense the app generated.
   */
  private async findMatches(
    householdId: string,
    rows: BankTransactionWithConnection[],
  ): Promise<Map<string, BankTransaction["possibleMatch"]>> {
    const result = new Map<string, BankTransaction["possibleMatch"]>();
    if (rows.length === 0) {
      return result;
    }
    const times = rows.map((row) => row.bookingDate.getTime());
    const from = new Date(Math.min(...times) - MATCH_WINDOW_DAYS * DAY_MS);
    const to = new Date(Math.max(...times) + MATCH_WINDOW_DAYS * DAY_MS);
    const expenses = await this.repo.findExpensesAround(householdId, from, to);
    for (const row of rows) {
      const amount = decimalToNumber(row.amount);
      const match = expenses.find(
        (expense) =>
          Math.abs(decimalToNumber(expense.amount) - amount) < 0.005 &&
          Math.abs(expense.date.getTime() - row.bookingDate.getTime()) <=
            MATCH_WINDOW_DAYS * DAY_MS,
      );
      if (match) {
        result.set(row.id, {
          expenseId: match.id,
          description: match.description,
          date: match.date.toISOString(),
          amount: decimalToNumber(match.amount),
        });
      }
    }
    return result;
  }

  private async requireOwnTransaction(
    householdId: string,
    userId: string,
    transactionId: string,
  ): Promise<BankTransactionWithConnection> {
    const row = await this.repo.findTransaction(transactionId);
    if (
      !row ||
      row.householdId !== householdId ||
      row.account.connection.userId !== userId
    ) {
      throw new NotFoundError("Bank transaction not found");
    }
    return row;
  }

  /** Turns a bank line into an expense, with the amount, date and split the user chose. */
  async importTransaction(
    householdId: string,
    userId: string,
    transactionId: string,
    input: CreateExpenseInput,
  ): Promise<Expense> {
    if (input.householdId !== householdId) {
      throw new ValidationError("Expense must belong to this household");
    }
    const row = await this.requireOwnTransaction(householdId, userId, transactionId);
    if (row.status !== "pending") {
      throw new ConflictError("This bank line was already handled");
    }
    const expense = await this.expenses.create(input);
    const linked = await this.repo.resolvePending(row.id, {
      status: "imported",
      expenseId: expense.id,
    });
    if (!linked) {
      await this.expenses.delete(expense.id);
      throw new ConflictError("This bank line was already handled");
    }
    logProductEvent({ name: "bank_transaction_imported" });
    return expense;
  }

  async ignoreTransaction(householdId: string, userId: string, transactionId: string): Promise<void> {
    const row = await this.requireOwnTransaction(householdId, userId, transactionId);
    if (!(await this.repo.resolvePending(row.id, { status: "ignored" }))) {
      throw new ConflictError("This bank line was already handled");
    }
  }

  /** Puts an ignored line back in the inbox. */
  async restoreTransaction(householdId: string, userId: string, transactionId: string): Promise<void> {
    const row = await this.requireOwnTransaction(householdId, userId, transactionId);
    if (!(await this.repo.resolvePending(row.id, { status: "pending" }, "ignored"))) {
      throw new ConflictError("Only an ignored bank line can be restored");
    }
  }
}

export const bankService = new BankService();
