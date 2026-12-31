import { createPrivateKey, type KeyObject } from "node:crypto";
import { SignJWT } from "jose";

const API_BASE_URL = "https://api.enablebanking.com";
const TOKEN_TTL_SECONDS = 3600;
const REQUEST_TIMEOUT_MS = 20_000;

export interface EnableBankingConfig {
  applicationId: string;
  privateKey: KeyObject;
  redirectUrl: string;
}

/**
 * Reads the Enable Banking settings. The private key may be given as PEM text
 * (with real or escaped newlines) or as base64 of that PEM.
 */
export function readEnableBankingConfig(env: NodeJS.ProcessEnv = process.env): EnableBankingConfig | null {
  const applicationId = env.ENABLE_BANKING_APP_ID?.trim();
  const rawKey = env.ENABLE_BANKING_PRIVATE_KEY?.trim();
  const redirectUrl = env.ENABLE_BANKING_REDIRECT_URL?.trim();
  if (!applicationId || !rawKey || !redirectUrl) {
    return null;
  }
  const pem = rawKey.includes("-----BEGIN")
    ? rawKey.replace(/\\n/g, "\n")
    : Buffer.from(rawKey, "base64").toString("utf8");
  return { applicationId, privateKey: createPrivateKey(pem), redirectUrl };
}

let cachedConfig: EnableBankingConfig | null | undefined;

export function getEnableBankingConfig(): EnableBankingConfig | null {
  if (cachedConfig === undefined) {
    try {
      cachedConfig = readEnableBankingConfig();
    } catch {
      cachedConfig = null;
    }
  }
  return cachedConfig;
}

export function isBankingConfigured(): boolean {
  return getEnableBankingConfig() !== null;
}

export class EnableBankingError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
    this.name = "EnableBankingError";
  }

  /** The consent ended at the bank or at Enable Banking: the user must reconnect. */
  get sessionEnded(): boolean {
    return (
      this.code === "EXPIRED_SESSION" ||
      this.code === "REVOKED_SESSION" ||
      this.code === "CLOSED_SESSION" ||
      this.code === "SESSION_DOES_NOT_EXIST"
    );
  }
}

export interface EbAspsp {
  name: string;
  country: string;
  logo?: string;
  psu_types?: string[];
  maximum_consent_validity?: number;
  beta?: boolean;
}

export interface EbAccount {
  /** Missing when the bank lists the account but gives no access to its payments. */
  uid?: string | null;
  /** Holder name, so often the same for every account. */
  name?: string | null;
  /** Description set by the holder or the bank. */
  details?: string | null;
  product?: string | null;
  cash_account_type?: string | null;
  currency: string;
}

export interface EbSession {
  session_id: string;
  accounts: EbAccount[];
  access: { valid_until: string };
}

export interface EbTransaction {
  entry_reference?: string | null;
  transaction_id?: string | null;
  transaction_amount: { currency: string; amount: string };
  credit_debit_indicator: "CRDT" | "DBIT";
  status: string;
  booking_date?: string | null;
  value_date?: string | null;
  transaction_date?: string | null;
  creditor?: { name?: string | null } | null;
  debtor?: { name?: string | null } | null;
  remittance_information?: string[] | null;
  note?: string | null;
}

export interface EbTransactionsPage {
  transactions: EbTransaction[];
  continuation_key?: string | null;
}

type Fetch = typeof fetch;

export class EnableBankingClient {
  constructor(
    private readonly config: EnableBankingConfig,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  get redirectUrl(): string {
    return this.config.redirectUrl;
  }

  async listAspsps(country: string): Promise<EbAspsp[]> {
    const data = await this.request<{ aspsps: EbAspsp[] }>(
      "GET",
      `/aspsps?country=${encodeURIComponent(country)}&psu_type=personal&service=AIS`,
    );
    return data.aspsps;
  }

  async startAuthorization(input: {
    aspspName: string;
    country: string;
    state: string;
    validUntil: Date;
    language?: string;
  }): Promise<{ url: string }> {
    return this.request<{ url: string }>("POST", "/auth", {
      access: { valid_until: input.validUntil.toISOString() },
      aspsp: { name: input.aspspName, country: input.country },
      state: input.state,
      redirect_url: this.config.redirectUrl,
      psu_type: "personal",
      ...(input.language ? { language: input.language } : {}),
    });
  }

  async createSession(code: string): Promise<EbSession> {
    return this.request<EbSession>("POST", "/sessions", { code });
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.request("DELETE", `/sessions/${encodeURIComponent(sessionId)}`);
  }

  async getTransactions(
    accountUid: string,
    dateFrom: string,
    continuationKey?: string,
  ): Promise<EbTransactionsPage> {
    const params = new URLSearchParams({ date_from: dateFrom });
    if (continuationKey) {
      params.set("continuation_key", continuationKey);
    }
    return this.request<EbTransactionsPage>(
      "GET",
      `/accounts/${encodeURIComponent(accountUid)}/transactions?${params.toString()}`,
    );
  }

  private async token(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({})
      .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: this.config.applicationId })
      .setIssuer("enablebanking.com")
      .setAudience("api.enablebanking.com")
      .setIssuedAt(now)
      .setExpirationTime(now + TOKEN_TTL_SECONDS)
      .sign(this.config.privateKey);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.fetchImpl(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await this.token()}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await response.text();
    const data: unknown = text.length > 0 ? safeJson(text) : {};
    if (!response.ok) {
      const error = (data ?? {}) as { message?: string; error?: string };
      throw new EnableBankingError(
        error.message ?? `Enable Banking request failed (${response.status})`,
        response.status,
        typeof error.error === "string" ? error.error : null,
      );
    }
    return data as T;
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

let cachedClient: EnableBankingClient | null = null;

export function getEnableBankingClient(): EnableBankingClient | null {
  const config = getEnableBankingConfig();
  if (!config) {
    return null;
  }
  cachedClient ??= new EnableBankingClient(config);
  return cachedClient;
}
