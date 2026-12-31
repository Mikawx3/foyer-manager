import { createHash, timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "../errors/app.errors.js";
import { isLocalDeployment } from "../lib/deployment.js";
import { isBankingConfigured } from "../lib/enable-banking.js";
import { assertHouseholdAccess } from "../lib/household-access.js";
import { enforceRateLimit, RATE_LIMITS } from "../lib/rate-limit.js";
import { getAuth } from "../middleware/auth.middleware.js";
import { parseOrThrow } from "../lib/validation.js";
import { bankService, type BankService } from "../services/bank.service.js";
import { createExpenseSchema } from "../validators/expense.validator.js";
import {
  bankCompletionSchema,
  bankConnectionParamsSchema,
  bankHouseholdParamSchema,
  bankTransactionParamsSchema,
  followBankAccountsSchema,
  listBankTransactionsQuerySchema,
  listInstitutionsQuerySchema,
  startBankConnectionSchema,
} from "../validators/bank.validator.js";

function assertBankingAvailable(): void {
  if (isLocalDeployment() || !isBankingConfigured()) {
    throw new NotFoundError("Bank connections are not available on this server");
  }
}

/**
 * Bank lines are personal: each signed-in member only sees and handles the
 * accounts they connected. Guest visits cannot connect a bank.
 */
function requireBankUser(c: Context, householdId: string): { userId: string; isAdmin: boolean } {
  assertBankingAvailable();
  const role = assertHouseholdAccess(c, householdId);
  const auth = getAuth(c);
  if (auth.isGuest || role === "guest") {
    throw new ForbiddenError("Create an account to connect a bank");
  }
  if (!auth.bankingAllowed) {
    throw new ForbiddenError("Bank connections are not open to this account");
  }
  return { userId: auth.userId, isAdmin: role === "admin" };
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Compared in constant time. */
function hasCronSecret(header: string | undefined): boolean {
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  if (secret.length < 16) {
    return false;
  }
  return timingSafeEqual(digest(header ?? ""), digest(`Bearer ${secret}`));
}

export class BankController {
  constructor(private readonly service: BankService = bankService) {}

  institutions = async (c: Context) => {
    const { id } = parseOrThrow(bankHouseholdParamSchema, c.req.param());
    requireBankUser(c, id);
    const { country } = parseOrThrow(listInstitutionsQuerySchema, c.req.query());
    return c.json(await this.service.listInstitutions(country), 200);
  };

  listConnections = async (c: Context) => {
    const { id } = parseOrThrow(bankHouseholdParamSchema, c.req.param());
    const { userId } = requireBankUser(c, id);
    return c.json(await this.service.listConnections(id, userId), 200);
  };

  startConnection = async (c: Context) => {
    const { id } = parseOrThrow(bankHouseholdParamSchema, c.req.param());
    const { userId } = requireBankUser(c, id);
    await enforceRateLimit(RATE_LIMITS.bankUser, userId);
    const body = parseOrThrow(startBankConnectionSchema, await c.req.json());
    const result = await this.service.startConnection(id, userId, body);
    return c.json(result, 201);
  };

  removeConnection = async (c: Context) => {
    const { id, connectionId } = parseOrThrow(bankConnectionParamsSchema, c.req.param());
    const { userId, isAdmin } = requireBankUser(c, id);
    await this.service.disconnect(id, userId, connectionId, isAdmin);
    return c.body(null, 204);
  };

  previewAccounts = async (c: Context) => {
    const { id, connectionId } = parseOrThrow(bankConnectionParamsSchema, c.req.param());
    const { userId } = requireBankUser(c, id);
    return c.json(await this.service.previewAccounts(id, userId, connectionId), 200);
  };

  followAccounts = async (c: Context) => {
    const { id, connectionId } = parseOrThrow(bankConnectionParamsSchema, c.req.param());
    const { userId } = requireBankUser(c, id);
    await enforceRateLimit(RATE_LIMITS.bankUser, userId);
    const { accountIds } = parseOrThrow(followBankAccountsSchema, await c.req.json());
    await this.service.followAccounts(id, userId, connectionId, accountIds);
    return c.body(null, 204);
  };

  sync = async (c: Context) => {
    const { id } = parseOrThrow(bankHouseholdParamSchema, c.req.param());
    const { userId } = requireBankUser(c, id);
    await enforceRateLimit(RATE_LIMITS.bankUser, userId);
    return c.json(await this.service.syncForUser(id, userId), 200);
  };

  listTransactions = async (c: Context) => {
    const { id } = parseOrThrow(bankHouseholdParamSchema, c.req.param());
    const { userId } = requireBankUser(c, id);
    const { status } = parseOrThrow(listBankTransactionsQuerySchema, c.req.query());
    return c.json(await this.service.listTransactions(id, userId, status), 200);
  };

  importTransaction = async (c: Context) => {
    const { id, transactionId } = parseOrThrow(bankTransactionParamsSchema, c.req.param());
    const { userId } = requireBankUser(c, id);
    const body = parseOrThrow(createExpenseSchema, await c.req.json());
    const expense = await this.service.importTransaction(id, userId, transactionId, body);
    return c.json(expense, 201);
  };

  ignoreTransaction = async (c: Context) => {
    const { id, transactionId } = parseOrThrow(bankTransactionParamsSchema, c.req.param());
    const { userId } = requireBankUser(c, id);
    await this.service.ignoreTransaction(id, userId, transactionId);
    return c.body(null, 204);
  };

  restoreTransaction = async (c: Context) => {
    const { id, transactionId } = parseOrThrow(bankTransactionParamsSchema, c.req.param());
    const { userId } = requireBankUser(c, id);
    await this.service.restoreTransaction(id, userId, transactionId);
    return c.body(null, 204);
  };

  /**
   * Public: the bank redirects the browser here after consent. It carries no session, so
   * nothing is finished here: the values go to the app in the URL fragment (never sent to
   * a server, a log or a referrer) and the app finishes with the signed-in user.
   */
  callback = (c: Context) => {
    const params = new URLSearchParams();
    for (const name of ["state", "code", "error"]) {
      const value = c.req.query(name);
      if (value !== undefined && value.length <= 2000) {
        params.set(name, value);
      }
    }
    c.header("Cache-Control", "no-store");
    return c.redirect(`/bank/callback#${params.toString()}`, 302);
  };

  complete = async (c: Context) => {
    assertBankingAvailable();
    const auth = getAuth(c);
    if (!auth.bankingAllowed) {
      throw new ForbiddenError("Bank connections are not open to this account");
    }
    const body = parseOrThrow(bankCompletionSchema, await c.req.json());
    return c.json(await this.service.completeConnection(auth.userId, body), 200);
  };

  /** Daily job (Vercel Cron). Requires `Authorization: Bearer $CRON_SECRET`. */
  cronSync = async (c: Context) => {
    if (!hasCronSecret(c.req.header("Authorization"))) {
      throw new UnauthorizedError("Authentication required");
    }
    if (!isBankingConfigured()) {
      return c.json({ connections: 0, newTransactions: 0 }, 200);
    }
    return c.json(await this.service.syncAll(), 200);
  };
}

export const bankController = new BankController();
