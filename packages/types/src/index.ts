export type SettlementPeriod = "none" | "monthly" | "quarterly" | "yearly";

export type HouseholdType = "solo" | "shared";

export type HouseholdRole = "admin" | "member" | "guest";

/** Placeholder member created for a solo household. Replaced when the admin invites someone. */
export const SOLO_SELF_NAME = "Me";

export interface Household {
  id: string;
  name: string;
  type: HouseholdType;
  settlementPeriod: SettlementPeriod;
  createdAt: string;
}

export interface HouseholdDeletionPreview {
  memberCount: number;
  expenseCount: number;
  expenseTotal: number;
  recurringExpenseCount: number;
  membersWithUnresolvedBalance: number;
  outstandingBalanceTotal: number;
}

export interface CreateHouseholdPayload {
  name: string;
  type: HouseholdType;
  settlementPeriod: SettlementPeriod;
}

export interface Settlement {
  id: string;
  householdId: string;
  fromTenantId: string;
  toTenantId: string;
  amount: number;
  note: string | null;
  date: string;
  createdAt: string;
}

export interface CreateSettlementPayload {
  fromTenantId: string;
  toTenantId: string;
  amount: number;
  note?: string;
  date?: string;
}

export interface UpdateHouseholdPayload {
  name?: string;
  settlementPeriod?: SettlementPeriod;
  type?: HouseholdType;
}

export interface UpdateTenantPayload {
  name?: string;
  color?: string;
  active?: boolean;
}

/** Household member (not a rental tenant). */
export interface Tenant {
  id: string;
  name: string;
  email: string;
  color?: string | null;
  active: boolean;
  archivedAt?: string | null;
  householdId: string;
  createdAt: string;
  /** True when an account is linked to this name in this household. */
  claimed: boolean;
  /** True when the signed-in account is the one linked to this name. */
  isCurrentUser: boolean;
}

export interface AuthResponse {
  token: string;
  householdId: string | null;
  isNewAccount?: boolean;
}

export interface RegisterPayload {
  email: string;
  password: string;
  householdName: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface GoogleAuthPayload {
  idToken: string;
  householdName?: string;
  confirmExistingAccount?: boolean;
}

export interface HouseholdMembershipSummary {
  householdId: string;
  role: HouseholdRole;
}

export interface AuthUser {
  userId: string;
  email: string;
  isGuest: boolean;
  /** This account may connect a bank (operator allow list). */
  bankingAllowed: boolean;
  householdId: string | null;
  household: Household | null;
  memberships: HouseholdMembershipSummary[];
}

export interface HouseholdInviteCreated {
  token: string;
  expiresAt: string;
}

export interface InviteMemberOption {
  id: string;
  name: string;
  color: string | null;
  claimed: boolean;
}

export interface HouseholdInvitePreview {
  householdId: string;
  householdName: string;
  members: InviteMemberOption[];
}

export interface AcceptInviteResponse {
  householdId: string;
  token: string | null;
  tenantId: string;
}

export interface HouseholdAccessMember {
  userId: string;
  name: string;
  role: HouseholdRole;
  isGuest: boolean;
  /** Null for guests, and when the reader is a guest. */
  email: string | null;
  joinedAt: string;
  /** Last visit, for guests only. */
  lastSeenAt: string | null;
}

export interface CompleteBankConnectionPayload {
  state?: string;
  code?: string;
  error?: string;
}

export interface CompleteBankConnectionResponse {
  householdId: string | null;
  outcome: "connected" | "cancelled" | "failed";
  /** Set when the bank shared several accounts: the person then picks the ones to follow. */
  chooseAccountsOf?: string;
}

/** An invite link that still works. The link itself is only shown when it is created. */
export interface HouseholdOpenInvite {
  id: string;
  createdAt: string;
  expiresAt: string;
}

export type DeploymentMode = "local" | "cloud";

export interface AppConfig {
  deploymentMode: DeploymentMode;
  googleClientId: string | null;
  /** True when bank connections (Enable Banking) are configured on this server. */
  bankingEnabled: boolean;
}

export interface CreateTenantPayload {
  name: string;
  email?: string;
  color?: string;
  householdId: string;
}

export const CATEGORY_COLOR_KEYS = [
  "rent",
  "groceries",
  "utilities",
  "internet",
  "streaming",
  "water",
  "insurance",
  "transport",
  "health",
  "teal",
  "pink",
  "other",
] as const;

export type CategoryColorKey = (typeof CATEGORY_COLOR_KEYS)[number];

export interface Category {
  id: string;
  name: string;
  slug?: string | null;
  color: CategoryColorKey;
  householdId: string;
}

export type SplitMode = "default" | "custom";

export interface DefaultSplit {
  id: string;
  householdId: string;
  categoryId: string | null;
  tenantId: string;
  percentage: number;
  createdAt: string;
  updatedAt: string;
}

export interface DefaultSplitRules {
  global: DefaultSplit[];
  byCategory: Record<string, DefaultSplit[]>;
}

export interface ResolvedDefaultSplit {
  tenantId: string;
  percentage: number;
}

export interface SplitPreview {
  tenantId: string;
  tenantName: string;
  percentage: number;
  amount: number;
}

export interface CreateExpensePayload {
  amount: number;
  description: string;
  categoryId: string;
  paidByTenantId: string;
  householdId: string;
  date: string;
  splitMode?: SplitMode;
  splits?: { tenantId: string; percentage: number }[];
  participantIds?: string[];
}

export interface UpdateExpensePayload {
  amount: number;
  description: string;
  categoryId: string;
  paidByTenantId: string;
  date: string;
  splitMode?: SplitMode;
  splits?: { tenantId: string; percentage: number }[];
  participantIds?: string[];
}

export interface Expense {
  id: string;
  amount: number;
  description: string;
  categoryId: string;
  paidByTenantId: string;
  householdId: string;
  recurringExpenseId?: string | null;
  splitMode: SplitMode;
  date: string;
  createdAt: string;
  splits?: ExpenseSplit[];
}

export type RecurringFrequency = "weekly" | "monthly" | "quarterly" | "yearly";

export interface RecurringExpenseSplit {
  tenantId: string;
  tenant: { id: string; name: string };
  percentage: number;
}

export interface RecurringExpense {
  id: string;
  householdId: string;
  title: string;
  amount: number;
  category?: string;
  paidById: string;
  paidBy: { id: string; name: string };
  frequency: RecurringFrequency;
  startDate: string;
  nextDueDate: string;
  active: boolean;
  splits: RecurringExpenseSplit[];
  generatedExpenseCount: number;
  createdAt: string;
}

export interface CreateRecurringExpensePayload {
  title: string;
  amount: number;
  category?: string;
  paidById: string;
  frequency: RecurringFrequency;
  startDate: string;
  splits?: { tenantId: string; percentage: number }[];
}

export interface UpdateRecurringExpensePayload {
  title?: string;
  amount?: number;
  category?: string | null;
  paidById?: string;
  frequency?: RecurringFrequency;
  startDate?: string;
  nextDueDate?: string;
  active?: boolean;
  splits?: { tenantId: string; percentage: number }[];
}

export interface PaginatedExpenses {
  data: Expense[];
  total: number;
  page: number;
  totalPages: number;
  recurringGeneratedCount?: number;
}

export interface ExpenseSplit {
  id: string;
  expenseId: string;
  tenantId: string;
  amount: number;
  percentage?: number;
}

export interface TenantBalance {
  tenantId: string;
  tenantName: string;
  paid: number;
  owed: number;
  /** Share of their own payments this member keeps for themselves: never owed to anyone. */
  personalShare: number;
  /** Money advanced on behalf of the other members (paid - personalShare). */
  paidForOthers: number;
  /** Share of the other members' payments charged to this member (owed - personalShare). */
  owedToOthers: number;
  balance: number;
  /** Settlements paid out by this member. */
  settledAmount: number;
  /** Settlements received by this member. */
  settledReceived: number;
}

export interface Income {
  id: string;
  householdId: string;
  tenantId: string;
  amount: number;
  label: string;
  month: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export type IncomeSource = "template" | "override" | "one-off";

/** Income resolved for a specific month (template + optional override). */
export interface ResolvedIncome {
  id: string;
  householdId: string;
  tenantId: string;
  amount: number;
  label: string;
  month: string;
  note?: string;
  source: IncomeSource;
  templateId?: string;
  overrideId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IncomeTemplate {
  id: string;
  householdId: string;
  tenantId: string;
  amount: number;
  label: string;
  note?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateIncomeTemplatePayload {
  tenantId: string;
  amount: number;
  label: string;
  note?: string;
  householdId: string;
}

export interface UpdateIncomeTemplatePayload {
  amount?: number;
  label?: string;
  note?: string;
  active?: boolean;
}

export interface CreateIncomePayload {
  tenantId: string;
  amount: number;
  label: string;
  month: string;
  note?: string;
  householdId: string;
}

export interface UpdateIncomePayload {
  amount?: number;
  label?: string;
  note?: string;
}

export interface CategoryExpenseStat {
  categoryId: string;
  categorySlug: string;
  amount: number;
  sharePercent: number;
  expenseCount: number;
}

export interface ExpenseStats {
  month: string;
  totalExpenses: number;
  expenseCount: number;
  largestExpense: { description: string; amount: number } | null;
  byCategory: CategoryExpenseStat[];
  trend: { month: string; total: number }[];
}

export interface IncomeStats {
  month: string;
  totalIncome: number;
  totalExpenses: number;
  savingsRate: number;
  remainingBudget: number;
  largestExpense: { description: string; amount: number } | null;
  byCategory: CategoryExpenseStat[];
  byTenant: {
    tenantId: string;
    tenantName: string;
    income: number;
    expenses: number;
    balance: number;
    savingsRate: number;
  }[];
  trend: {
    month: string;
    income: number;
    expenses: number;
    savings: number;
  }[];
}

export interface GrowthTotals {
  accounts: number;
  googleAccounts: number;
  guests: number;
  households: number;
  activatedHouseholds: number;
  sharedHouseholds: number;
  expenses: number;
  invites: number;
}

export interface GrowthDay {
  date: string;
  accounts: number;
  guests: number;
  households: number;
  invites: number;
  expenses: number;
}

export interface GrowthStats {
  generatedAt: string;
  windowDays: number;
  totals: GrowthTotals;
  daily: GrowthDay[];
}

/** A bank the user can connect through open banking (PSD2). */
export interface BankInstitution {
  name: string;
  country: string;
  logo: string | null;
}

export type BankConnectionStatus = "pending" | "active" | "expired" | "revoked" | "error";

export type BankAccountKind = "current" | "card" | "savings" | "other";

export interface BankAccountSummary {
  id: string;
  name: string | null;
  kind: BankAccountKind;
  currency: string;
  /** False when the person chose not to receive its payments. */
  followed: boolean;
}

/** A payment shown to help choose which accounts to follow. */
export interface BankAccountLine {
  id: string;
  label: string;
  amount: number;
  currency: string;
  bookingDate: string;
  /** Already added or ignored: it will not be offered again. */
  handled: boolean;
  /** The line of another account that shows the same payment. */
  sameAs: string | null;
}

export interface BankAccountPreview extends BankAccountSummary {
  /** Payments of the last 30 days, latest first. Empty when the account is not followed. */
  lines: BankAccountLine[];
}

export interface FollowBankAccountsPayload {
  accountIds: string[];
}

export interface BankConnection {
  id: string;
  householdId: string;
  aspspName: string;
  aspspCountry: string;
  status: BankConnectionStatus;
  validUntil: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
  accounts: BankAccountSummary[];
}

export interface StartBankConnectionPayload {
  aspspName: string;
  country: string;
}

export interface StartBankConnectionResponse {
  url: string;
}

export interface BankSyncResult {
  connections: number;
  newTransactions: number;
}

export type BankTransactionStatus = "pending" | "imported" | "ignored";

/** An expense already in the household that looks like this bank line. */
export interface BankTransactionMatch {
  expenseId: string;
  description: string;
  date: string;
  amount: number;
}

export interface BankTransaction {
  id: string;
  householdId: string;
  connectionId: string;
  aspspName: string;
  amount: number;
  currency: string;
  label: string;
  bookingDate: string;
  status: BankTransactionStatus;
  expenseId: string | null;
  /** Member linked to the account owner, to prefill "paid by". */
  ownerTenantId: string | null;
  possibleMatch: BankTransactionMatch | null;
}

export type ImportBankTransactionPayload = CreateExpensePayload;
