import type {
  BankAccountPreview,
  AppConfig,
  BankConnection,
  BankInstitution,
  BankSyncResult,
  BankTransaction,
  BankTransactionStatus,
  StartBankConnectionPayload,
  StartBankConnectionResponse,
  AuthResponse,
  AuthUser,
  Category,
  CategoryColorKey,
  CreateExpensePayload,
  CreateHouseholdPayload,
  CreateIncomePayload,
  CreateSettlementPayload,
  DefaultSplit,
  DefaultSplitRules,
  Expense,
  ExpenseSplit,
  FollowBankAccountsPayload,
  ExpenseStats,
  Household,
  HouseholdAccessMember,
  HouseholdDeletionPreview,
  HouseholdInviteCreated,
  HouseholdInvitePreview,
  HouseholdOpenInvite,
  CompleteBankConnectionPayload,
  CompleteBankConnectionResponse,
  AcceptInviteResponse,
  Income,
  IncomeStats,
  IncomeTemplate,
  CreateIncomeTemplatePayload,
  UpdateIncomeTemplatePayload,
  ResolvedIncome,
  CreateRecurringExpensePayload,
  GoogleAuthPayload,
  LoginPayload,
  PaginatedExpenses,
  RecurringExpense,
  RegisterPayload,
  ResolvedDefaultSplit,
  Settlement,
  Tenant,
  UpdateTenantPayload,
  UpdateRecurringExpensePayload,
  TenantBalance,
  UpdateExpensePayload,
  UpdateHouseholdPayload,
  UpdateIncomePayload,
} from "@foyer/types";
import axios, { isAxiosError } from "axios";
import i18n from "../i18n.ts";
import { clearAuth, getToken, setToken } from "./auth-storage.ts";

export interface ApiErrorBody {
  error: string;
  details?: unknown;
}

const api = axios.create({
  baseURL: "/api",
  headers: { "Content-Type": "application/json" },
});

let cachedDeploymentMode: AppConfig["deploymentMode"] | null = null;

export function getCachedDeploymentMode(): AppConfig["deploymentMode"] | null {
  return cachedDeploymentMode;
}

api.interceptors.request.use((config) => {
  if (getCachedDeploymentMode() === "local") {
    return config;
  }
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    const refreshed = response.headers["x-session-token"];
    if (typeof refreshed === "string" && refreshed.length > 0) {
      setToken(refreshed);
    }
    return response;
  },
  (error) => {
    if (isAxiosError(error) && error.response?.status === 401) {
      clearAuth();
      if (
        getCachedDeploymentMode() !== "local" &&
        window.location.pathname !== "/login" &&
        window.location.pathname !== "/register" &&
        !window.location.pathname.startsWith("/invite/")
      ) {
        window.location.assign("/login");
      }
    }
    return Promise.reject(error);
  },
);

export function getApiErrorMessage(error: unknown): string {
  if (isAxiosError(error) && error.response?.status === 429) {
    const seconds = Number(error.response.headers["retry-after"]);
    const minutes = Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds / 60)) : 15;
    return i18n.t("errors:tooManyAttempts", { count: minutes });
  }
  if (isAxiosError(error) && error.response?.data) {
    const data = error.response.data as ApiErrorBody;
    if (typeof data.error === "string") {
      return data.error;
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return i18n.t("errors:somethingWentWrong");
}

export async function getConfig(): Promise<AppConfig> {
  const { data } = await api.get<AppConfig>("/config");
  cachedDeploymentMode = data.deploymentMode;
  return data;
}

export async function login(input: LoginPayload): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/login", input);
  return data;
}

export async function postSignupStarted(): Promise<void> {
  await api.post("/auth/signup-started", {});
}

export async function register(input: RegisterPayload): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/register", input);
  return data;
}

export async function startGuestSession(): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/guest-start", {});
  return data;
}

export function isExistingAccountConflict(error: unknown): boolean {
  if (!isAxiosError(error) || error.response?.status !== 409) {
    return false;
  }
  const data: unknown = error.response.data;
  if (typeof data !== "object" || data === null || !("details" in data)) {
    return false;
  }
  const details = data.details;
  if (typeof details !== "object" || details === null || !("code" in details)) {
    return false;
  }
  return details.code === "existing_account";
}

export async function loginWithGoogle(input: GoogleAuthPayload): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/google", input);
  return data;
}

export async function getMe(): Promise<AuthUser> {
  const { data } = await api.get<AuthUser>("/auth/me");
  return data;
}

/** Ends every session of this account, this browser included. */
export async function signOutEverywhere(): Promise<void> {
  await api.post("/auth/sign-out-everywhere");
}

export async function getHouseholds(): Promise<Household[]> {
  const { data } = await api.get<Household[]>("/households");
  return data;
}

export async function getHouseholdAccess(householdId: string): Promise<HouseholdAccessMember[]> {
  const { data } = await api.get<HouseholdAccessMember[]>(`/households/${householdId}/access`);
  return data;
}

export async function upgradeGuestAccount(
  householdId: string,
  input: { email: string; password: string; tenantId?: string },
): Promise<AcceptInviteResponse> {
  const { data } = await api.post<AcceptInviteResponse>(
    `/households/${householdId}/guest-account`,
    input,
  );
  return data;
}

export async function removeHouseholdAccess(householdId: string, userId: string): Promise<void> {
  await api.delete(`/households/${householdId}/access/${userId}`);
}

export async function getHouseholdInvites(householdId: string): Promise<HouseholdOpenInvite[]> {
  const { data } = await api.get<HouseholdOpenInvite[]>(`/households/${householdId}/invites`);
  return data;
}

export async function cancelHouseholdInvite(householdId: string, inviteId: string): Promise<void> {
  await api.delete(`/households/${householdId}/invites/${inviteId}`);
}

export async function createHouseholdInvite(householdId: string): Promise<HouseholdInviteCreated> {
  const { data } = await api.post<HouseholdInviteCreated>(`/households/${householdId}/invites`);
  return data;
}

export async function getInvitePreview(token: string): Promise<HouseholdInvitePreview> {
  const { data } = await api.get<HouseholdInvitePreview>(`/invites/${encodeURIComponent(token)}`);
  return data;
}

export async function acceptInvite(
  token: string,
  input: { mode: "guest"; tenantId: string } | { mode: "member"; tenantId: string },
): Promise<AcceptInviteResponse> {
  const { data } = await api.post<AcceptInviteResponse>(
    `/invites/${encodeURIComponent(token)}/accept`,
    input,
  );
  return data;
}

export async function registerWithInvite(
  token: string,
  input: { email: string; password: string; tenantId?: string; name?: string },
): Promise<AcceptInviteResponse> {
  const { data } = await api.post<AcceptInviteResponse>(
    `/invites/${encodeURIComponent(token)}/register`,
    input,
  );
  return data;
}

export async function claimHouseholdTenant(
  householdId: string,
  tenantId: string,
): Promise<Tenant> {
  const { data } = await api.post<Tenant>(
    `/households/${householdId}/tenants/${tenantId}/claim`,
  );
  return data;
}

export async function createHousehold(input: CreateHouseholdPayload): Promise<Household> {
  const { data } = await api.post<Household>("/households", input);
  return data;
}

export async function createHouseholdTenant(
  householdId: string,
  input: { name: string; color?: string; email?: string },
): Promise<Tenant> {
  const { data } = await api.post<Tenant>(`/households/${householdId}/tenants`, input);
  return data;
}

export async function getHousehold(id: string): Promise<Household> {
  const { data } = await api.get<Household>(`/households/${id}`);
  return data;
}

export async function getHouseholdDeletionPreview(
  householdId: string,
): Promise<HouseholdDeletionPreview> {
  const { data } = await api.get<HouseholdDeletionPreview>(
    `/households/${householdId}/deletion-preview`,
  );
  return data;
}

export async function getTenants(
  householdId: string,
  options?: { includeArchived?: boolean },
): Promise<Tenant[]> {
  const { data } = await api.get<Tenant[]>("/tenants", {
    params: {
      householdId,
      ...(options?.includeArchived && { includeArchived: true }),
    },
  });
  return data;
}

export async function createTenant(input: {
  name: string;
  email?: string;
  householdId: string;
}): Promise<Tenant> {
  const { data } = await api.post<Tenant>("/tenants", input);
  return data;
}

export async function deleteTenant(id: string): Promise<void> {
  await api.delete(`/tenants/${id}`);
}

export interface DeleteHouseholdTenantResult {
  tenant: Tenant;
  mode: "hard";
  switchedToSolo: boolean;
}

export interface UpdateHouseholdTenantResult {
  tenant: Tenant;
  switchedToSolo?: boolean;
  switchedToShared?: boolean;
}

export interface TenantRemovalPreview {
  balance: number;
  hasHistory: boolean;
  wouldSwitchToSolo: boolean;
}

export async function getTenantRemovalPreview(
  householdId: string,
  tenantId: string,
): Promise<TenantRemovalPreview> {
  const { data } = await api.get<TenantRemovalPreview>(
    `/households/${householdId}/tenants/${tenantId}/removal-preview`,
  );
  return data;
}

export async function deleteHouseholdTenant(
  householdId: string,
  tenantId: string,
): Promise<DeleteHouseholdTenantResult> {
  const { data } = await api.delete<DeleteHouseholdTenantResult>(
    `/households/${householdId}/tenants/${tenantId}`,
  );
  return data;
}

export async function updateHouseholdTenant(
  householdId: string,
  tenantId: string,
  input: UpdateTenantPayload,
): Promise<UpdateHouseholdTenantResult> {
  const { data } = await api.patch<UpdateHouseholdTenantResult>(
    `/households/${householdId}/tenants/${tenantId}`,
    input,
  );
  return data;
}

export async function getCategories(householdId: string): Promise<Category[]> {
  const { data } = await api.get<Category[]>("/categories", {
    params: { householdId },
  });
  return data;
}

export async function createCategory(input: {
  name: string;
  householdId: string;
  color?: CategoryColorKey;
}): Promise<Category> {
  const { data } = await api.post<Category>("/categories", input);
  return data;
}

export async function deleteCategory(id: string): Promise<void> {
  await api.delete(`/categories/${id}`);
}

export interface ExpenseListParams {
  page?: number;
  limit?: number;
  month?: string;
  categoryId?: string;
  search?: string;
  participantScope?: "shared" | "personal" | "all";
}

export async function getExpenses(
  householdId: string,
  params: ExpenseListParams = {},
): Promise<PaginatedExpenses> {
  const { data } = await api.get<PaginatedExpenses>("/expenses", {
    params: {
      householdId,
      page: params.page ?? 1,
      limit: params.limit ?? 10,
      ...(params.month !== undefined && params.month !== "" && { month: params.month }),
      ...(params.categoryId !== undefined && params.categoryId !== "" && {
        categoryId: params.categoryId,
      }),
      ...(params.search !== undefined && params.search !== "" && { search: params.search }),
      ...(params.participantScope !== undefined && {
        participantScope: params.participantScope,
      }),
    },
  });
  return data;
}

export async function createExpense(input: CreateExpensePayload): Promise<Expense> {
  const { data } = await api.post<Expense>("/expenses", input);
  return data;
}

export async function updateExpense(id: string, input: UpdateExpensePayload): Promise<Expense> {
  const { data } = await api.patch<Expense>(`/expenses/${id}`, input);
  return data;
}

export async function deleteExpense(id: string): Promise<void> {
  await api.delete(`/expenses/${id}`);
}

export async function createSplits(
  expenseId: string,
  input: { splits: { tenantId: string; percentage: number }[] },
): Promise<ExpenseSplit[]> {
  const { data } = await api.post<ExpenseSplit[]>(`/expenses/${expenseId}/splits`, input);
  return data;
}

export async function getSplits(expenseId: string): Promise<ExpenseSplit[]> {
  const { data } = await api.get<ExpenseSplit[]>(`/expenses/${expenseId}/splits`);
  return data;
}

export async function resetExpenseSplits(expenseId: string): Promise<ExpenseSplit[]> {
  const { data } = await api.post<ExpenseSplit[]>(`/expenses/${expenseId}/splits/reset`);
  return data;
}

export async function getDefaultSplits(householdId: string): Promise<DefaultSplitRules> {
  const { data } = await api.get<DefaultSplitRules>(`/households/${householdId}/default-splits`);
  return data;
}

export async function putDefaultSplits(
  householdId: string,
  input: {
    categoryId: string | null;
    splits: { tenantId: string; percentage: number }[];
  },
): Promise<DefaultSplit[]> {
  const { data } = await api.put<DefaultSplit[]>(
    `/households/${householdId}/default-splits`,
    input,
  );
  return data;
}

export async function deleteCategoryDefaultSplits(
  householdId: string,
  categoryId: string,
): Promise<void> {
  await api.delete(`/households/${householdId}/default-splits`, {
    params: { categoryId },
  });
}

export async function resolveDefaultSplits(
  householdId: string,
  categoryId: string,
): Promise<ResolvedDefaultSplit[]> {
  const { data } = await api.get<ResolvedDefaultSplit[]>(
    `/households/${householdId}/default-splits/resolve`,
    { params: { categoryId } },
  );
  return data;
}

export async function getBalances(
  householdId: string,
  period: "all" | "current" = "all",
): Promise<TenantBalance[]> {
  const { data } = await api.get<TenantBalance[]>(`/households/${householdId}/balances`, {
    params: { period },
  });
  return data;
}

export async function updateHousehold(
  id: string,
  input: UpdateHouseholdPayload,
): Promise<Household> {
  const { data } = await api.patch<Household>(`/households/${id}`, input);
  return data;
}

export async function deleteHousehold(id: string): Promise<Household> {
  const { data } = await api.delete<Household>(`/households/${id}`);
  return data;
}

export async function getSettlements(householdId: string): Promise<Settlement[]> {
  const { data } = await api.get<Settlement[]>(`/households/${householdId}/settlements`);
  return data;
}

export async function createSettlement(
  householdId: string,
  input: CreateSettlementPayload,
): Promise<Settlement> {
  const { data } = await api.post<Settlement>(`/households/${householdId}/settlements`, input);
  return data;
}

export async function deleteSettlement(
  householdId: string,
  settlementId: string,
): Promise<Settlement> {
  const { data } = await api.delete<Settlement>(
    `/households/${householdId}/settlements/${settlementId}`,
  );
  return data;
}

export async function getRecurringExpenses(householdId: string): Promise<RecurringExpense[]> {
  const { data } = await api.get<RecurringExpense[]>(
    `/households/${householdId}/recurring-expenses`,
  );
  return data;
}

export async function createRecurringExpense(
  householdId: string,
  input: CreateRecurringExpensePayload,
): Promise<RecurringExpense> {
  const { data } = await api.post<RecurringExpense>(
    `/households/${householdId}/recurring-expenses`,
    input,
  );
  return data;
}

export async function updateRecurringExpense(
  householdId: string,
  recurringId: string,
  input: UpdateRecurringExpensePayload,
): Promise<RecurringExpense> {
  const { data } = await api.patch<RecurringExpense>(
    `/households/${householdId}/recurring-expenses/${recurringId}`,
    input,
  );
  return data;
}

export async function deleteRecurringExpense(
  householdId: string,
  recurringId: string,
  { deleteExpenses = false }: { deleteExpenses?: boolean } = {},
): Promise<RecurringExpense> {
  const { data } = await api.delete<RecurringExpense>(
    `/households/${householdId}/recurring-expenses/${recurringId}`,
    { params: deleteExpenses ? { deleteExpenses: "true" } : undefined },
  );
  return data;
}

export async function generateRecurringExpense(
  householdId: string,
  recurringId: string,
): Promise<Expense> {
  const { data } = await api.post<Expense>(
    `/households/${householdId}/recurring-expenses/${recurringId}/generate`,
  );
  return data;
}

export async function listIncomes(
  householdId: string,
  month: string,
): Promise<ResolvedIncome[]> {
  const { data } = await api.get<ResolvedIncome[]>(`/households/${householdId}/incomes`, {
    params: { month },
  });
  return data;
}

export async function listIncomeTemplates(householdId: string): Promise<IncomeTemplate[]> {
  const { data } = await api.get<IncomeTemplate[]>(
    `/households/${householdId}/incomes/templates`,
  );
  return data;
}

export async function createIncomeTemplate(
  householdId: string,
  payload: CreateIncomeTemplatePayload,
): Promise<IncomeTemplate> {
  const { data } = await api.post<IncomeTemplate>(
    `/households/${householdId}/incomes/templates`,
    payload,
  );
  return data;
}

export async function updateIncomeTemplate(
  householdId: string,
  templateId: string,
  payload: UpdateIncomeTemplatePayload,
): Promise<IncomeTemplate> {
  const { data } = await api.patch<IncomeTemplate>(
    `/households/${householdId}/incomes/templates/${templateId}`,
    payload,
  );
  return data;
}

export async function deleteIncomeTemplate(
  householdId: string,
  templateId: string,
): Promise<IncomeTemplate> {
  const { data } = await api.delete<IncomeTemplate>(
    `/households/${householdId}/incomes/templates/${templateId}`,
  );
  return data;
}

export async function createIncome(
  householdId: string,
  payload: CreateIncomePayload,
): Promise<Income> {
  const { data } = await api.post<Income>(`/households/${householdId}/incomes`, payload);
  return data;
}

export async function updateIncome(
  householdId: string,
  incomeId: string,
  payload: UpdateIncomePayload,
): Promise<Income> {
  const { data } = await api.patch<Income>(
    `/households/${householdId}/incomes/${incomeId}`,
    payload,
  );
  return data;
}

export async function deleteIncome(householdId: string, incomeId: string): Promise<Income> {
  const { data } = await api.delete<Income>(
    `/households/${householdId}/incomes/${incomeId}`,
  );
  return data;
}

export async function getIncomeStats(
  householdId: string,
  month: string,
  participantScope: "shared" | "personal" | "all" = "all",
  focusTenantId?: string,
): Promise<IncomeStats> {
  const { data } = await api.get<IncomeStats>(`/households/${householdId}/incomes/stats`, {
    params: {
      month,
      participantScope,
      ...(focusTenantId !== undefined && { focusTenantId }),
    },
  });
  return data;
}

export async function getExpenseStats(
  householdId: string,
  month: string,
  participantScope: "shared" | "personal" | "all" = "all",
): Promise<ExpenseStats> {
  const { data } = await api.get<ExpenseStats>(`/households/${householdId}/expenses/stats`, {
    params: { month, participantScope },
  });
  return data;
}

export async function getBankInstitutions(
  householdId: string,
  country = "FR",
): Promise<BankInstitution[]> {
  const { data } = await api.get<BankInstitution[]>(`/households/${householdId}/bank/institutions`, {
    params: { country },
  });
  return data;
}

export async function getBankConnections(householdId: string): Promise<BankConnection[]> {
  const { data } = await api.get<BankConnection[]>(`/households/${householdId}/bank/connections`);
  return data;
}

export async function startBankConnection(
  householdId: string,
  input: StartBankConnectionPayload & { language?: "fr" | "en" },
): Promise<StartBankConnectionResponse> {
  const { data } = await api.post<StartBankConnectionResponse>(
    `/households/${householdId}/bank/connections`,
    input,
  );
  return data;
}

/** Last step after the bank: only works for the account that started the connection. */
export async function completeBankConnection(
  input: CompleteBankConnectionPayload,
): Promise<CompleteBankConnectionResponse> {
  const { data } = await api.post<CompleteBankConnectionResponse>("/banking/complete", input);
  return data;
}

export async function deleteBankConnection(householdId: string, connectionId: string): Promise<void> {
  await api.delete(`/households/${householdId}/bank/connections/${connectionId}`);
}

/** The accounts of a bank with their recent payments, to choose which ones to follow. */
export async function getBankAccounts(
  householdId: string,
  connectionId: string,
): Promise<BankAccountPreview[]> {
  const { data } = await api.get<BankAccountPreview[]>(
    `/households/${householdId}/bank/connections/${connectionId}/accounts`,
  );
  return data;
}

export async function followBankAccounts(
  householdId: string,
  connectionId: string,
  input: FollowBankAccountsPayload,
): Promise<void> {
  await api.put(`/households/${householdId}/bank/connections/${connectionId}/accounts`, input);
}

export async function syncBank(householdId: string): Promise<BankSyncResult> {
  const { data } = await api.post<BankSyncResult>(`/households/${householdId}/bank/sync`);
  return data;
}

export async function getBankTransactions(
  householdId: string,
  status: BankTransactionStatus = "pending",
): Promise<BankTransaction[]> {
  const { data } = await api.get<BankTransaction[]>(`/households/${householdId}/bank/transactions`, {
    params: { status },
  });
  return data;
}

export async function importBankTransaction(
  householdId: string,
  transactionId: string,
  input: CreateExpensePayload,
): Promise<Expense> {
  const { data } = await api.post<Expense>(
    `/households/${householdId}/bank/transactions/${transactionId}/import`,
    input,
  );
  return data;
}

export async function ignoreBankTransaction(householdId: string, transactionId: string): Promise<void> {
  await api.post(`/households/${householdId}/bank/transactions/${transactionId}/ignore`);
}

/** Puts an ignored line back in the review list. */
export async function restoreBankTransaction(householdId: string, transactionId: string): Promise<void> {
  await api.post(`/households/${householdId}/bank/transactions/${transactionId}/restore`);
}
