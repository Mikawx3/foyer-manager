import { Prisma } from "@prisma/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ConflictError, ForbiddenError, NotFoundError } from "../errors/app.errors.js";
import { signBankState } from "../lib/bank-state.js";
import { EnableBankingError, type EnableBankingClient } from "../lib/enable-banking.js";
import type { BankRepository } from "../repositories/bank.repository.js";
import type { TenantRepository } from "../repositories/tenant.repository.js";
import { BankService } from "./bank.service.js";
import type { ExpenseService } from "./expense.service.js";

const householdId = "clh12345678901234567890123";
const userId = "clu12345678901234567890123";
const otherUserId = "clu22345678901234567890123";
const now = new Date("2026-12-20T10:00:00.000Z");

beforeAll(() => {
  process.env.JWT_SECRET = "test-secret-for-bank-service-0123456789";
});

function connection(overrides: Record<string, unknown> = {}) {
  return {
    id: "conn-1",
    householdId,
    userId,
    provider: "enablebanking",
    aspspName: "Boursorama",
    aspspCountry: "FR",
    sessionId: "sess-1",
    status: "active",
    validUntil: new Date("2027-06-01T00:00:00.000Z"),
    lastSyncedAt: null as Date | null,
    lastError: null,
    createdAt: now,
    accounts: [
      { id: "acc-1", connectionId: "conn-1", providerAccountId: "uid-1", name: "Compte", kind: "CACC", currency: "EUR", followed: true, createdAt: now },
    ],
    ...overrides,
  };
}

function account(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    connectionId: "conn-1",
    providerAccountId: `uid-${id}`,
    name: "Compte",
    kind: "CACC",
    currency: "EUR",
    followed: true,
    createdAt: now,
    ...overrides,
  };
}

function transactionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "tx-1",
    householdId,
    accountId: "acc-1",
    externalId: "ref:1",
    amount: new Prisma.Decimal(42.5),
    currency: "EUR",
    label: "CARREFOUR",
    bookingDate: new Date("2026-12-05T12:00:00.000Z"),
    status: "pending",
    expenseId: null,
    duplicateOfId: null,
    createdAt: now,
    account: { connectionId: "conn-1", connection: connection() },
    ...overrides,
  };
}

function makeRepo(overrides: Partial<Record<keyof BankRepository, unknown>> = {}) {
  return {
    createPendingConnection: vi.fn(),
    findConnection: vi.fn(),
    listConnections: vi.fn().mockResolvedValue([]),
    listActiveConnections: vi.fn().mockResolvedValue([]),
    listAllConnections: vi.fn().mockResolvedValue([]),
    activateConnection: vi.fn(),
    markConnection: vi.fn(),
    deleteConnection: vi.fn().mockResolvedValue(undefined),
    deleteStalePendingConnections: vi.fn(),
    insertTransactions: vi.fn().mockResolvedValue(0),
    hideDuplicateLines: vi.fn().mockResolvedValue(0),
    setFollowedAccounts: vi.fn().mockResolvedValue(undefined),
    dropUnfollowedLines: vi.fn().mockResolvedValue(undefined),
    listRecentLines: vi.fn().mockResolvedValue([]),
    listEndedConnections: vi.fn().mockResolvedValue([]),
    rememberHandledLines: vi.fn().mockResolvedValue(undefined),
    replaceEndedConnection: vi.fn().mockResolvedValue(undefined),
    forgetHandledLines: vi.fn().mockResolvedValue(undefined),
    deleteExpiredHandledLines: vi.fn().mockResolvedValue(undefined),
    listTransactions: vi.fn().mockResolvedValue([]),
    countPending: vi.fn(),
    findTransaction: vi.fn(),
    resolvePending: vi.fn().mockResolvedValue(true),
    findExpensesAround: vi.fn().mockResolvedValue([]),
    ...overrides,
  } as unknown as BankRepository & Record<string, ReturnType<typeof vi.fn>>;
}

function makeClient(overrides: Partial<Record<keyof EnableBankingClient, unknown>> = {}) {
  return {
    listAspsps: vi
      .fn()
      .mockResolvedValue([{ name: "Boursorama", country: "FR", maximum_consent_validity: 7776000 }]),
    startAuthorization: vi.fn().mockResolvedValue({ url: "https://bank.test/consent" }),
    createSession: vi.fn(),
    deleteSession: vi.fn().mockResolvedValue(undefined),
    getTransactions: vi.fn().mockResolvedValue({ transactions: [] }),
    ...overrides,
  } as unknown as EnableBankingClient & Record<string, ReturnType<typeof vi.fn>>;
}

const tenants = {
  findByHouseholdAndUser: vi.fn().mockResolvedValue({ id: "tenant-me" }),
} as unknown as TenantRepository;

function makeService(repo: BankRepository, client: EnableBankingClient | null, expenses?: ExpenseService) {
  return new BankService(
    repo,
    expenses ?? ({ create: vi.fn(), delete: vi.fn() } as unknown as ExpenseService),
    tenants,
    () => client,
    () => now,
  );
}

describe("BankService.startConnection", () => {
  it("caps the consent at the bank's maximum and returns the consent url", async () => {
    const repo = makeRepo({
      createPendingConnection: vi.fn().mockResolvedValue({ id: "conn-1" }),
    });
    const client = makeClient();
    const service = makeService(repo, client);

    const result = await service.startConnection(householdId, userId, {
      aspspName: "Boursorama",
      country: "fr",
    });

    expect(result.url).toBe("https://bank.test/consent");
    const call = (client.startAuthorization as ReturnType<typeof vi.fn>).mock.calls[0][0];
    // 90 days from the bank, minus one minute of margin.
    expect(call.validUntil.getTime()).toBe(now.getTime() + 7776000 * 1000 - 60_000);
    expect(call.country).toBe("FR");
  });

  it("rejects a bank that is not in the list", async () => {
    const service = makeService(makeRepo(), makeClient());
    await expect(
      service.startConnection(householdId, userId, { aspspName: "Nope", country: "FR" }),
    ).rejects.toThrow("Unknown bank");
  });

  it("is unavailable when Enable Banking is not configured", async () => {
    const service = makeService(makeRepo(), null);
    await expect(service.listInstitutions("FR")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("BankService.completeConnection", () => {
  it("activates the pending link, syncs, and sends the user back", async () => {
    const pending = connection({ status: "pending", sessionId: null, accounts: [] });
    const repo = makeRepo({
      findConnection: vi.fn().mockResolvedValue(pending),
      activateConnection: vi.fn().mockResolvedValue(connection()),
    });
    const client = makeClient({
      createSession: vi.fn().mockResolvedValue({
        session_id: "sess-1",
        accounts: [{ uid: "uid-1", name: "Compte", cash_account_type: "CACC", currency: "EUR" }],
        access: { valid_until: "2027-03-20T10:00:00Z" },
      }),
    });
    const service = makeService(repo, client);

    const result = await service.completeConnection(userId, {
      state: await signBankState("conn-1"),
      code: "code-1",
    });

    expect(result).toEqual({ householdId, outcome: "connected" });
    expect(repo.activateConnection).toHaveBeenCalledWith("conn-1", {
      sessionId: "sess-1",
      validUntil: new Date("2027-03-20T10:00:00Z"),
      accounts: [{ uid: "uid-1", name: "Compte", kind: "CACC", currency: "EUR" }],
    });
    expect(client.getTransactions).toHaveBeenCalledWith("uid-1", "2026-11-20", undefined);
  });

  it("keeps the usable accounts when the bank lists one without access", async () => {
    const repo = makeRepo({
      findConnection: vi.fn().mockResolvedValue(connection({ status: "pending", sessionId: null })),
      activateConnection: vi.fn().mockResolvedValue(connection()),
    });
    const client = makeClient({
      createSession: vi.fn().mockResolvedValue({
        session_id: "sess-1",
        accounts: [
          { name: "Carte", currency: "EUR" },
          { uid: null, name: "Livret", currency: "EUR" },
          { uid: "uid-1", currency: "EUR" },
        ],
        access: { valid_until: "2027-03-20T10:00:00Z" },
      }),
    });

    const result = await makeService(repo, client).completeConnection(userId, {
      state: await signBankState("conn-1"),
      code: "code-1",
    });

    expect(result.outcome).toBe("connected");
    expect(repo.activateConnection).toHaveBeenCalledWith(
      "conn-1",
      expect.objectContaining({
        accounts: [{ uid: "uid-1", name: null, kind: null, currency: "EUR" }],
      }),
    );
  });

  it("asks which accounts to follow when the bank shares several", async () => {
    const linked = connection({ accounts: [account("acc-1"), account("acc-2", { kind: "CARD" })] });
    const repo = makeRepo({
      findConnection: vi.fn().mockResolvedValue(connection({ status: "pending", sessionId: null })),
      activateConnection: vi.fn().mockResolvedValue(linked),
    });
    const client = makeClient({
      createSession: vi.fn().mockResolvedValue({
        session_id: "sess-1",
        accounts: [
          { uid: "uid-acc-1", currency: "EUR" },
          { uid: "uid-acc-2", currency: "EUR" },
        ],
        access: { valid_until: "2027-03-20T10:00:00Z" },
      }),
    });

    const result = await makeService(repo, client).completeConnection(userId, {
      state: await signBankState("conn-1"),
      code: "code-1",
    });

    expect(result).toEqual({ householdId, outcome: "connected", chooseAccountsOf: "conn-1" });
    expect(client.getTransactions).toHaveBeenCalledTimes(2);
  });

  it("logs why a link failed, with codes only", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const pending = () => vi.fn().mockResolvedValue(connection({ status: "pending", sessionId: null }));
    const state = await signBankState("conn-1");

    await makeService(makeRepo({ findConnection: pending() }), makeClient()).completeConnection(userId, {
      state,
      error: "server_error",
    });
    await makeService(makeRepo({ findConnection: pending() }), makeClient()).completeConnection(userId, {
      state,
      error: "someone@example.test said no",
    });
    await makeService(
      makeRepo({ findConnection: pending() }),
      makeClient({
        createSession: vi.fn().mockRejectedValue(new EnableBankingError("FR76 1234", 400, "ASPSP_ERROR")),
      }),
    ).completeConnection(userId, { state, code: "code-1" });

    expect(log.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual([
      { kind: "bank_connection_failed", step: "bank", reason: "server_error" },
      { kind: "bank_connection_failed", step: "bank", reason: "unknown" },
      { kind: "bank_connection_failed", step: "session", reason: "ASPSP_ERROR" },
    ]);
    log.mockRestore();
  });

  it("drops the pending link when the user refused at the bank", async () => {
    const repo = makeRepo({
      findConnection: vi.fn().mockResolvedValue(connection({ status: "pending" })),
    });
    const service = makeService(repo, makeClient());
    const result = await service.completeConnection(userId, {
      state: await signBankState("conn-1"),
      error: "access_denied",
    });
    expect(result).toEqual({ householdId, outcome: "cancelled" });
    expect(repo.deleteConnection).toHaveBeenCalledWith("conn-1");
  });

  it("ignores a forged state", async () => {
    const repo = makeRepo();
    const service = makeService(repo, makeClient());
    const result = await service.completeConnection(userId, { state: "forged", code: "x" });
    expect(result).toEqual({ householdId: null, outcome: "failed" });
    expect(repo.findConnection).not.toHaveBeenCalled();
  });

  it("refuses to finish a link that someone else started", async () => {
    const repo = makeRepo({
      findConnection: vi.fn().mockResolvedValue(connection({ status: "pending", sessionId: null })),
    });
    const client = makeClient();
    const result = await makeService(repo, client).completeConnection(otherUserId, {
      state: await signBankState("conn-1"),
      code: "victim-code",
    });
    expect(result).toEqual({ householdId: null, outcome: "failed" });
    expect(client.createSession).not.toHaveBeenCalled();
    expect(repo.deleteConnection).not.toHaveBeenCalled();
  });

  it("closes the consent when saving the link fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const repo = makeRepo({
      findConnection: vi.fn().mockResolvedValue(connection({ status: "pending", sessionId: null })),
      activateConnection: vi.fn().mockRejectedValue(new Error("database down")),
    });
    const client = makeClient({
      createSession: vi.fn().mockResolvedValue({
        session_id: "sess-new",
        accounts: [],
        access: { valid_until: "2027-03-20T10:00:00Z" },
      }),
    });
    const result = await makeService(repo, client).completeConnection(userId, {
      state: await signBankState("conn-1"),
      code: "code-1",
    });
    expect(result.outcome).toBe("failed");
    expect(client.deleteSession).toHaveBeenCalledWith("sess-new");
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe("BankService.closeConnections", () => {
  it("ends every consent, and forgets the link even when the provider is down", async () => {
    const repo = makeRepo({
      listAllConnections: vi.fn().mockResolvedValue([
        { id: "conn-1", sessionId: "sess-1" },
        { id: "conn-2", sessionId: null },
      ]),
    });
    const client = makeClient({ deleteSession: vi.fn().mockRejectedValue(new Error("down")) });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await makeService(repo, client).closeConnections({ householdId });

    expect(client.deleteSession).toHaveBeenCalledTimes(2);
    expect(repo.deleteConnection).toHaveBeenCalledWith("conn-1");
    expect(repo.deleteConnection).toHaveBeenCalledWith("conn-2");
    expect(repo.forgetHandledLines).toHaveBeenCalledWith({ householdId });
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe("BankService.syncConnection", () => {
  it("stores booked debits across pages, starting a few days before the last sync", async () => {
    const repo = makeRepo({ insertTransactions: vi.fn().mockResolvedValue(1) });
    const client = makeClient({
      getTransactions: vi
        .fn()
        .mockResolvedValueOnce({
          transactions: [
            {
              entry_reference: "A",
              transaction_amount: { currency: "EUR", amount: "10.00" },
              credit_debit_indicator: "DBIT",
              status: "BOOK",
              booking_date: "2026-12-18",
            },
            {
              entry_reference: "B",
              transaction_amount: { currency: "EUR", amount: "2000.00" },
              credit_debit_indicator: "CRDT",
              status: "BOOK",
              booking_date: "2026-12-18",
            },
          ],
          continuation_key: "next",
        })
        .mockResolvedValueOnce({ transactions: [], continuation_key: null }),
    });
    const service = makeService(repo, client);

    const inserted = await service.syncConnection(
      connection({ lastSyncedAt: new Date("2026-12-19T10:00:00.000Z") }),
    );

    expect(inserted).toBe(2);
    expect(client.getTransactions).toHaveBeenNthCalledWith(1, "uid-1", "2026-12-14", undefined);
    expect(client.getTransactions).toHaveBeenNthCalledWith(2, "uid-1", "2026-12-14", "next");
    const firstBatch = (repo.insertTransactions as ReturnType<typeof vi.fn>).mock.calls[0][2];
    expect(firstBatch).toHaveLength(1);
    expect(repo.markConnection).toHaveBeenCalledWith("conn-1", { lastSyncedAt: now, lastError: null });
  });

  it("leaves the accounts not followed alone, and does not count the lines sent twice", async () => {
    const repo = makeRepo({
      insertTransactions: vi.fn().mockResolvedValue(3),
      hideDuplicateLines: vi.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(2),
    });
    const client = makeClient();

    const inserted = await makeService(repo, client).syncConnection(
      connection({
        lastSyncedAt: new Date("2026-12-19T10:00:00.000Z"),
        accounts: [account("acc-1"), account("acc-2"), account("acc-3", { followed: false })],
      }),
    );

    expect(inserted).toBe(4);
    expect(vi.mocked(client.getTransactions).mock.calls.map(([uid]) => uid)).toEqual([
      "uid-acc-1",
      "uid-acc-2",
    ]);
    // Further back than the lines fetched: older ones may still wait next to their twin.
    expect(repo.hideDuplicateLines).toHaveBeenCalledWith("conn-1", new Date("2026-11-13T00:00:00.000Z"));
  });

  it("takes over from an ended link to the same bank on the first sync", async () => {
    const ended = connection({ id: "conn-0", status: "expired" });
    const repo = makeRepo({ listEndedConnections: vi.fn().mockResolvedValue([ended]) });
    const active = connection();

    await makeService(repo, makeClient()).syncConnection(active);

    expect(repo.rememberHandledLines).toHaveBeenCalledWith(
      ended,
      new Date("2026-11-20T00:00:00.000Z"),
      31,
    );
    expect(repo.replaceEndedConnection).toHaveBeenCalledWith(ended, active);
  });

  it("keeps the ended link when the new one has no account or its first sync fails", async () => {
    const ended = connection({ id: "conn-0", status: "expired" });
    const repo = makeRepo({ listEndedConnections: vi.fn().mockResolvedValue([ended]) });
    const down = makeClient({
      getTransactions: vi.fn().mockRejectedValue(new EnableBankingError("x", 503)),
    });

    await makeService(repo, makeClient()).syncConnection(connection({ accounts: [] }));
    await makeService(repo, down).syncConnection(connection());

    expect(repo.replaceEndedConnection).not.toHaveBeenCalled();
  });

  it("marks the link expired when the bank consent ended", async () => {
    const repo = makeRepo();
    const client = makeClient({
      getTransactions: vi.fn().mockRejectedValue(new EnableBankingError("x", 401, "EXPIRED_SESSION")),
    });
    await makeService(repo, client).syncConnection(connection());
    expect(repo.markConnection).toHaveBeenCalledWith("conn-1", {
      status: "expired",
      lastError: "EXPIRED_SESSION",
    });
  });

  it("does not call the bank once the consent date passed", async () => {
    const repo = makeRepo();
    const client = makeClient();
    await makeService(repo, client).syncConnection(
      connection({ validUntil: new Date("2026-12-01T00:00:00.000Z") }),
    );
    expect(client.getTransactions).not.toHaveBeenCalled();
    expect(repo.markConnection).toHaveBeenCalledWith("conn-1", { status: "expired" });
  });
});

describe("BankService accounts", () => {
  const several = (overrides: Record<string, unknown> = {}) =>
    connection({
      lastSyncedAt: now,
      accounts: [account("acc-1"), account("acc-2", { kind: "CARD", followed: false })],
      ...overrides,
    });

  it("shows the recent payments of the accounts followed", async () => {
    const repo = makeRepo({
      findConnection: vi.fn().mockResolvedValue(several()),
      listRecentLines: vi.fn().mockResolvedValue([
        transactionRow(),
        transactionRow({ id: "tx-2", status: "ignored" }),
        transactionRow({ id: "tx-3", accountId: "acc-2", status: "imported" }),
      ]),
    });
    const [current, card] = await makeService(repo, makeClient()).previewAccounts(
      householdId,
      userId,
      "conn-1",
    );
    expect(current).toMatchObject({ id: "acc-1", kind: "current", followed: true });
    expect(current.lines).toEqual([
      expect.objectContaining({ id: "tx-1", amount: 42.5, handled: false, sameAs: null }),
      expect.objectContaining({ id: "tx-2", handled: true }),
    ]);
    expect(card).toMatchObject({ id: "acc-2", kind: "card", followed: false, lines: [] });
  });

  it("shows and changes nothing for someone else, another household or an ended link", async () => {
    const service = (link: unknown) => {
      const repo = makeRepo({ findConnection: vi.fn().mockResolvedValue(link) });
      return { repo, service: makeService(repo, makeClient()) };
    };
    const cases = [
      { ...service(several()), user: otherUserId },
      { ...service(several({ householdId: "clh22345678901234567890123" })), user: userId },
      { ...service(several({ status: "expired" })), user: userId },
      { ...service(null), user: userId },
    ];
    for (const { repo, service: bank, user } of cases) {
      await expect(bank.previewAccounts(householdId, user, "conn-1")).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        bank.followAccounts(householdId, user, "conn-1", ["acc-1"]),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(repo.listRecentLines).not.toHaveBeenCalled();
      expect(repo.setFollowedAccounts).not.toHaveBeenCalled();
    }
  });

  it("fetches 30 days of an account before following it, then groups its lines", async () => {
    const repo = makeRepo({ findConnection: vi.fn().mockResolvedValue(several()) });
    const client = makeClient();
    await makeService(repo, client).followAccounts(householdId, userId, "conn-1", ["acc-2"]);
    expect(vi.mocked(client.getTransactions).mock.calls).toEqual([["uid-acc-2", "2026-11-20", undefined]]);
    expect(repo.setFollowedAccounts).toHaveBeenCalledWith("conn-1", ["acc-2"]);
    expect(repo.hideDuplicateLines).toHaveBeenCalledOnce();
  });

  it("changes nothing when the bank does not answer", async () => {
    const repo = makeRepo({ findConnection: vi.fn().mockResolvedValue(several()) });
    const client = makeClient({
      getTransactions: vi.fn().mockRejectedValue(new EnableBankingError("x", 503, null)),
    });
    await expect(
      makeService(repo, client).followAccounts(householdId, userId, "conn-1", ["acc-1", "acc-2"]),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.setFollowedAccounts).not.toHaveBeenCalled();
    expect(repo.dropUnfollowedLines).toHaveBeenCalledWith("conn-1");
  });

  it("refuses an account of another link", async () => {
    const repo = makeRepo({ findConnection: vi.fn().mockResolvedValue(several()) });
    await expect(
      makeService(repo, makeClient()).followAccounts(householdId, userId, "conn-1", ["acc-1", "acc-9"]),
    ).rejects.toThrow("Unknown bank account");
    expect(repo.setFollowedAccounts).not.toHaveBeenCalled();
  });
});

describe("BankService transactions", () => {
  it("flags a line that matches an existing expense", async () => {
    const repo = makeRepo({
      listTransactions: vi.fn().mockResolvedValue([transactionRow()]),
      findExpensesAround: vi.fn().mockResolvedValue([
        {
          id: "exp-1",
          amount: new Prisma.Decimal(42.5),
          description: "Courses",
          date: new Date("2026-12-04T00:00:00.000Z"),
        },
      ]),
    });
    const [line] = await makeService(repo, makeClient()).listTransactions(householdId, userId, "pending");
    expect(line.possibleMatch?.expenseId).toBe("exp-1");
    expect(line.ownerTenantId).toBe("tenant-me");
    expect(line.amount).toBe(42.5);
  });

  it("imports a line as an expense and links it", async () => {
    const repo = makeRepo({ findTransaction: vi.fn().mockResolvedValue(transactionRow()) });
    const expenses = {
      create: vi.fn().mockResolvedValue({ id: "exp-new" }),
      delete: vi.fn(),
    } as unknown as ExpenseService;
    const input = {
      householdId,
      amount: 42.5,
      description: "Courses",
      categoryId: "cat",
      paidByTenantId: "tenant-me",
      date: "2026-12-05",
    };
    const expense = await makeService(repo, makeClient(), expenses).importTransaction(
      householdId,
      userId,
      "tx-1",
      input as never,
    );
    expect(expense.id).toBe("exp-new");
    expect(repo.resolvePending).toHaveBeenCalledWith("tx-1", { status: "imported", expenseId: "exp-new" });
  });

  it("removes the new expense when another tab handled the line first", async () => {
    const repo = makeRepo({
      findTransaction: vi.fn().mockResolvedValue(transactionRow()),
      resolvePending: vi.fn().mockResolvedValue(false),
    });
    const expenses = {
      create: vi.fn().mockResolvedValue({ id: "exp-new" }),
      delete: vi.fn(),
    } as unknown as ExpenseService;
    await expect(
      makeService(repo, makeClient(), expenses).importTransaction(householdId, userId, "tx-1", {
        householdId,
      } as never),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(expenses.delete).toHaveBeenCalledWith("exp-new");
  });

  it("hides another member's bank lines", async () => {
    const repo = makeRepo({ findTransaction: vi.fn().mockResolvedValue(transactionRow()) });
    await expect(
      makeService(repo, makeClient()).ignoreTransaction(householdId, otherUserId, "tx-1"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("lets only the owner or an admin remove a bank link", async () => {
    const repo = makeRepo({ findConnection: vi.fn().mockResolvedValue(connection()) });
    const client = makeClient();
    const service = makeService(repo, client);
    await expect(service.disconnect(householdId, otherUserId, "conn-1", false)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await service.disconnect(householdId, otherUserId, "conn-1", true);
    expect(client.deleteSession).toHaveBeenCalledWith("sess-1");
    expect(repo.rememberHandledLines).toHaveBeenCalledOnce();
    expect(repo.deleteConnection).toHaveBeenCalledWith("conn-1");
    expect(vi.mocked(repo.rememberHandledLines).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(repo.deleteConnection).mock.invocationCallOrder[0],
    );
  });
});
