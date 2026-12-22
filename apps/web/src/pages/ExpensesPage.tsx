import type { Category, Expense, ExpenseSplit, Tenant } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { BankInboxSection } from "../components/expenses/BankInboxSection.tsx";
import { ExpenseEditModal } from "../components/expenses/ExpenseEditModal.tsx";
import { MakeRecurringModal } from "../components/expenses/MakeRecurringModal.tsx";
import { ParticipantScopeToggle } from "../components/expenses/ParticipantScopeToggle.tsx";
import { RecurringExpensesSection } from "../components/expenses/RecurringExpensesSection.tsx";
import { ChartSkeleton } from "../components/dashboard/ChartSkeleton.tsx";
import { KpiGridSkeleton } from "../components/dashboard/KpiGridSkeleton.tsx";
import { CategorySpendingChart } from "../components/stats/CategorySpendingChart.tsx";
import { ExpenseStatsKpis } from "../components/stats/ExpenseStatsKpis.tsx";
import { MonthNavigator } from "../components/stats/MonthNavigator.tsx";
import { selectClassName } from "../components/forms/FormField.tsx";
import { ExpenseForm } from "../components/forms/ExpenseForm.tsx";
import { SplitForm } from "../components/forms/SplitForm.tsx";
import { CategoryBadge } from "../components/ui/CategoryBadge.tsx";
import { SplitModeBadge } from "../components/ui/SplitModeBadge.tsx";
import { EmptyState } from "../components/ui/EmptyState.tsx";
import { ErrorMessage } from "../components/ui/ErrorMessage.tsx";
import { ConfirmModal } from "../components/ui/ConfirmModal.tsx";
import { Modal } from "../components/ui/Modal.tsx";
import { ListSkeleton } from "../components/ui/Skeleton.tsx";
import { useFormat } from "../hooks/useFormat.ts";
import { useHouseholdPermissions } from "../hooks/useHouseholdPermissions.ts";
import {
  createCategory,
  createExpense,
  createSplits,
  deleteExpense,
  getApiErrorMessage,
  getCategories,
  getExpenseStats,
  getExpenses,
  getHousehold,
  getSplits,
  getTenants,
  resetExpenseSplits,
} from "../lib/api.ts";
import { getCategoryDisplayName } from "../lib/category-label.ts";
import { toggleCategoryFilter } from "../lib/category-stats.ts";
import { exportExpensesToCSV, getCsvHeaders, slugifyHouseholdName } from "../lib/export.ts";
import { isSoloHousehold } from "../lib/household-mode.ts";
import { formatTenantName } from "../lib/format-tenant-name.ts";
import { getActiveTenants } from "../lib/active-tenants.ts";
import {
  currentMonthValue,
  type ExpenseListFilters,
  type ParticipantScope,
} from "../lib/expense-list-filters.ts";
import {
  initialSplitsFromExpenseSplits,
  isExpenseSplitsComplete,
  splitParticipantsFromExpenseSplits,
} from "../lib/expense-splits.ts";
import { queryKeys } from "../lib/query-keys.ts";
import { useDeploymentMode } from "../contexts/DeploymentModeContext.tsx";
import { mutationToastHandlers } from "../lib/toast.ts";
import { markFirstExpenseSaved } from "../lib/guest-account-prompt.ts";
import type { CreateExpenseForm, UpdateExpenseForm } from "../lib/schemas.ts";
import {
  amount,
  btnPrimary,
  btnSecondary,
  card,
  fabBottomOffset,
  fabButton,
  iconBtn,
  inlineError,
  pageActionsRow,
  pageSubtitle,
  pageTitle,
} from "../lib/ui-classes.ts";

function SplitsSummaryList({
  splits,
  tenantNameById,
  formatCurrency,
}: {
  splits: ExpenseSplit[];
  tenantNameById: Map<string, string>;
  formatCurrency: (amount: number) => string;
}) {
  return (
    <ul className="space-y-1 text-sm text-stone-600">
      {splits.map((split) => (
        <li key={split.id}>
          {tenantNameById.get(split.tenantId) ?? split.tenantId}:{" "}
          <span className={amount}>{formatCurrency(split.amount)}</span>
          {split.percentage !== undefined && ` (${split.percentage}%)`}
        </li>
      ))}
    </ul>
  );
}

function ExpenseSplits({
  expense,
  householdId,
  tenants,
  expenseFilters,
  canEdit,
  recurringAction,
}: {
  expense: Expense;
  householdId: string;
  tenants: Tenant[];
  expenseFilters: ExpenseListFilters;
  canEdit: boolean;
  recurringAction: ReactNode;
}) {
  const expenseId = expense.id;
  const [expanded, setExpanded] = useState(false);
  const queryClient = useQueryClient();
  const { t } = useTranslation("expenses");
  const { t: tCommon } = useTranslation("common");
  const { t: tToast } = useTranslation("toast");
  const { formatCurrency } = useFormat();

  const splitsQuery = useQuery({
    queryKey: queryKeys.splits(expenseId),
    queryFn: () => getSplits(expenseId),
    enabled: tenants.length > 0,
  });

  const splitMutation = useMutation({
    mutationFn: (input: { splits: { tenantId: string; percentage: number }[] }) =>
      createSplits(expenseId, input),
    ...mutationToastHandlers({
      successMessage: tToast("splitsSaved"),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.splits(expenseId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.balances(householdId) });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.expenses(householdId, expenseFilters),
        });
        setExpanded(false);
      },
    }),
  });

  const resetMutation = useMutation({
    mutationFn: () => resetExpenseSplits(expenseId),
    ...mutationToastHandlers({
      successMessage: tToast("splitsResetToDefault"),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.splits(expenseId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.balances(householdId) });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.expenses(householdId, expenseFilters),
        });
      },
    }),
  });

  const tenantNameById = new Map(tenants.map((tenant) => [tenant.id, formatTenantName(tenant)]));
  const splits = splitsQuery.data ?? [];
  const splitsComplete = isExpenseSplitsComplete(splits, tenants);

  const splitParticipantTenants = useMemo(
    () => splitParticipantsFromExpenseSplits(tenants, splits),
    [tenants, splits],
  );

  const splitFormInitialSplits = useMemo(
    () => initialSplitsFromExpenseSplits(splitParticipantTenants, splits),
    [splitParticipantTenants, splits],
  );

  const toggleLabel = expanded
    ? t("hideSplits")
    : splitsComplete
      ? t("showSplits")
      : t("customizeSplits");

  return (
    <div className="mt-3 border-t border-border pt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className={btnSecondary}
          disabled={splitsQuery.isLoading}
        >
          {splitsQuery.isLoading ? tCommon("loadingSplits") : toggleLabel}
        </button>
        {canEdit && expense.splitMode === "custom" && (
          <button
            type="button"
            className={btnSecondary}
            disabled={resetMutation.isPending}
            onClick={() => resetMutation.mutate()}
          >
            {resetMutation.isPending ? tCommon("resetting") : t("resetToDefault")}
          </button>
        )}
        {recurringAction}
      </div>
      {resetMutation.isError && (
        <p className={`mt-2 ${inlineError}`}>{getApiErrorMessage(resetMutation.error)}</p>
      )}
      {expanded && !splitsQuery.isLoading && (
        <>
          {splitsComplete && (
            <p className="mt-2 text-xs font-medium text-stone-500">{tCommon("splitBetweenAllMembers")}</p>
          )}
          {splits.length > 0 && (
            <div className="mt-2">
              <SplitsSummaryList
                splits={splits}
                tenantNameById={tenantNameById}
                formatCurrency={formatCurrency}
              />
            </div>
          )}
          {canEdit && !splitsComplete && tenants.length > 0 && (
            <>
              <SplitForm
                tenants={splitParticipantTenants}
                initialSplits={splitFormInitialSplits}
                onSubmit={(data) => splitMutation.mutate(data)}
                isPending={splitMutation.isPending}
              />
              {splitMutation.isError && (
                <p className={`mt-2 ${inlineError}`}>{getApiErrorMessage(splitMutation.error)}</p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export function ExpensesPage() {
  const { id: householdId = "" } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { t } = useTranslation("expenses");
  const { t: tCommon } = useTranslation("common");
  const { t: tNav } = useTranslation("nav");
  const { t: tToast } = useTranslation("toast");
  const { t: tRecurring } = useTranslation("recurring");
  const { t: tExport } = useTranslation("export");
  const { t: tCategories } = useTranslation("categories");
  const { t: tStats } = useTranslation("stats");
  const { formatCurrency, formatDate } = useFormat();
  const { bankingEnabled } = useDeploymentMode();
  const { canEdit, canUseBank } = useHouseholdPermissions(householdId);
  const showBankInbox = bankingEnabled && canUseBank;

  const csvHeaders = useMemo(() => getCsvHeaders(tExport), [tExport]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [recurringSource, setRecurringSource] = useState<Expense | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; description: string } | null>(
    null,
  );
  const [page, setPage] = useState(1);
  const [month, setMonth] = useState(() => {
    const monthParam = searchParams.get("month");
    if (monthParam !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam)) {
      return monthParam;
    }
    return currentMonthValue();
  });
  const [categoryId, setCategoryId] = useState(() => searchParams.get("categoryId") ?? "");
  const [limit, setLimit] = useState(10);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [participantScope, setParticipantScope] = useState<ParticipantScope>("all");
  const [activeTab, setActiveTab] = useState<"expenses" | "recurring">("expenses");
  const lastGeneratedToastRef = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const tenantsQuery = useQuery({
    queryKey: queryKeys.tenants(householdId),
    queryFn: () => getTenants(householdId, { includeArchived: true }),
    enabled: Boolean(householdId),
  });

  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(householdId),
    queryFn: () => getCategories(householdId),
    enabled: Boolean(householdId),
  });

  const householdQuery = useQuery({
    queryKey: queryKeys.household(householdId),
    queryFn: () => getHousehold(householdId),
    enabled: Boolean(householdId),
  });

  const isSolo = householdQuery.data ? isSoloHousehold(householdQuery.data) : false;
  const effectiveParticipantScope: ParticipantScope = isSolo ? "all" : participantScope;

  const expenseFilters: ExpenseListFilters = {
    page,
    limit,
    month,
    participantScope: effectiveParticipantScope,
    ...(categoryId !== "" && { categoryId }),
    ...(search !== "" && { search }),
  };

  const expensesQuery = useQuery({
    queryKey: queryKeys.expenses(householdId, expenseFilters),
    queryFn: () =>
      getExpenses(householdId, {
        page,
        limit,
        month,
        participantScope: effectiveParticipantScope,
        ...(categoryId !== "" && { categoryId }),
        ...(search !== "" && { search }),
      }),
    enabled: Boolean(householdId),
  });

  const expenseStatsQuery = useQuery({
    queryKey: queryKeys.expenseStats(householdId, month, effectiveParticipantScope),
    queryFn: () => getExpenseStats(householdId, month, effectiveParticipantScope),
    enabled: Boolean(householdId),
  });

  const createCategoryMutation = useMutation({
    mutationFn: createCategory,
    onSuccess: (created) => {
      queryClient.setQueryData<Category[]>(queryKeys.categories(householdId), (current) => {
        if (!current) {
          return [created];
        }
        if (current.some((category) => category.id === created.id)) {
          return current;
        }
        return [...current, created];
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.categories(householdId) });
    },
  });

  const createExpenseMutation = useMutation({
    mutationFn: createExpense,
    ...mutationToastHandlers({
      successMessage: tToast("expenseRecorded"),
      onSuccess: () => {
        setPage(1);
        void queryClient.invalidateQueries({ queryKey: ["expenses", householdId] });
        void queryClient.invalidateQueries({ queryKey: ["expense-stats", householdId] });
        void queryClient.invalidateQueries({ queryKey: queryKeys.balances(householdId) });
        setModalOpen(false);
      },
    }),
  });

  const expenseList = expensesQuery.data?.data ?? [];
  const totalExpenses = expensesQuery.data?.total ?? 0;
  const totalPages = expensesQuery.data?.totalPages ?? 1;
  const recurringGeneratedCount = expensesQuery.data?.recurringGeneratedCount ?? 0;

  useEffect(() => {
    if (
      recurringGeneratedCount > 0 &&
      expensesQuery.isSuccess &&
      recurringGeneratedCount !== lastGeneratedToastRef.current
    ) {
      lastGeneratedToastRef.current = recurringGeneratedCount;
      toast.success(tRecurring("recurringAutoGenerated", { count: recurringGeneratedCount }));
      void queryClient.invalidateQueries({ queryKey: queryKeys.balances(householdId) });
    }
  }, [
    recurringGeneratedCount,
    expensesQuery.isSuccess,
    householdId,
    queryClient,
    tRecurring,
  ]);

  const deleteExpenseMutation = useMutation({
    mutationFn: deleteExpense,
    ...mutationToastHandlers({
      successMessage: tToast("expenseDeleted"),
      onSuccess: () => {
        setPendingDelete(null);
        void queryClient.invalidateQueries({ queryKey: ["expenses", householdId] });
        void queryClient.invalidateQueries({ queryKey: ["expense-stats", householdId] });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.expenses(householdId, expenseFilters),
        });
        void queryClient.invalidateQueries({ queryKey: queryKeys.balances(householdId) });
      },
    }),
  });

  const categoryById = new Map(categoriesQuery.data?.map((category) => [category.id, category]) ?? []);
  const categoryNameById = new Map(
    categoriesQuery.data?.map((category) => [
      category.id,
      getCategoryDisplayName(category, tCategories),
    ]) ?? [],
  );
  const tenantNameById = new Map(
    tenantsQuery.data?.map((tenant) => [tenant.id, formatTenantName(tenant)]) ?? [],
  );
  const activeTenantsForPickers = getActiveTenants(tenantsQuery.data ?? []);

  const isLoading =
    expensesQuery.isLoading || tenantsQuery.isLoading || categoriesQuery.isLoading;

  const canAddExpense = activeTenantsForPickers.length > 0;

  const handleCreateCategory = (input: { name: string }) =>
    createCategoryMutation.mutateAsync({
      name: input.name,
      householdId,
    });

  const handleExportCsv = async () => {
    const customExpenses = expenseList.filter((expense) => expense.splitMode === "custom");
    const splitsByExpenseId = new Map<string, ExpenseSplit[]>(
      await Promise.all(
        customExpenses.map(async (expense) => [expense.id, await getSplits(expense.id)] as const),
      ),
    );
    const expensesForExport = expenseList.map((expense) => ({
      ...expense,
      ...(expense.splitMode === "custom" && {
        splits: splitsByExpenseId.get(expense.id),
      }),
    }));
    const householdSlug = slugifyHouseholdName(
      householdQuery.data?.name ?? tExport("defaultHouseholdSlug"),
    );
    const filename = `expenses-${householdSlug}-${month}.csv`;
    exportExpensesToCSV(
      expensesForExport,
      filename,
      {
        categoryNameById,
        tenantNameById,
      },
      csvHeaders,
      tenantsQuery.data ?? [],
      tExport,
    );
    toast.success(tExport("csvExported", { count: expenseList.length }));
  };

  const handleCreateExpense = async (data: CreateExpenseForm | UpdateExpenseForm) => {
    if ("householdId" in data) {
      const wasEmpty = (expensesQuery.data?.total ?? 0) === 0;
      await createExpenseMutation.mutateAsync(data);
      if (wasEmpty) {
        markFirstExpenseSaved();
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className={pageActionsRow}>
        <div>
          <h1 className={pageTitle}>{t("title")}</h1>
          <p className={pageSubtitle}>{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={`${btnSecondary} inline-flex items-center gap-2`}
            disabled={isLoading || expenseList.length === 0}
            onClick={handleExportCsv}
          >
            <Download className="h-4 w-4" strokeWidth={2} />
            {t("exportCsv")}
          </button>
          {canAddExpense && (
            <button
              type="button"
              className={`${btnPrimary} hidden items-center gap-2 md:inline-flex`}
              onClick={() => setModalOpen(true)}
            >
              <Plus className="h-4 w-4" strokeWidth={2} />
              {t("newExpense")}
            </button>
          )}
        </div>
      </div>

      {categoriesQuery.isSuccess && (
        <div>
          <section className="min-w-0">
            <div className="mb-4 flex gap-2 border-b border-border">
              <button
                type="button"
                className={`border-b-2 px-3 py-2 text-sm font-medium transition active:opacity-70 ${
                  activeTab === "expenses"
                    ? "border-primary text-primary"
                    : "border-transparent text-stone-600 hover:text-stone-900"
                }`}
                onClick={() => setActiveTab("expenses")}
              >
                {tNav("expensesTab")}
              </button>
              <button
                type="button"
                className={`border-b-2 px-3 py-2 text-sm font-medium transition active:opacity-70 ${
                  activeTab === "recurring"
                    ? "border-primary text-primary"
                    : "border-transparent text-stone-600 hover:text-stone-900"
                }`}
                onClick={() => setActiveTab("recurring")}
              >
                {tNav("recurringTab")}
              </button>
            </div>

            {activeTab === "recurring" && categoriesQuery.data && (
              <RecurringExpensesSection
                householdId={householdId}
                categories={categoriesQuery.data}
                tenants={activeTenantsForPickers}
                canEdit={canEdit}
              />
            )}

            {activeTab === "expenses" && (
              <>
            {showBankInbox && categoriesQuery.data && (
              <div className="mb-6">
                <BankInboxSection
                  householdId={householdId}
                  categories={categoriesQuery.data}
                  tenants={activeTenantsForPickers}
                  isSolo={isSolo}
                  onCreateCategory={handleCreateCategory}
                />
              </div>
            )}
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <MonthNavigator
                month={month}
                onChange={(nextMonth) => {
                  setMonth(nextMonth);
                  setPage(1);
                }}
              />
              {!isSolo && (
                <ParticipantScopeToggle
                  value={participantScope}
                  onChange={(nextScope) => {
                    setParticipantScope(nextScope);
                    setPage(1);
                  }}
                />
              )}
            </div>

            {expenseStatsQuery.isLoading && (
              <div className="mb-4 space-y-4">
                <KpiGridSkeleton />
                <ChartSkeleton />
              </div>
            )}

            {expenseStatsQuery.isSuccess && expenseStatsQuery.data && categoriesQuery.data && (
              <div className="mb-6 space-y-4">
                <ExpenseStatsKpis
                  stats={expenseStatsQuery.data}
                  topCategory={expenseStatsQuery.data.byCategory[0] ?? null}
                  getTopCategoryLabel={(id) => categoryNameById.get(id) ?? tCommon("unknown")}
                />
                <CategorySpendingChart
                  title={t("statsTitle")}
                  emptyMessage={tStats("spendingByCategoryEmpty")}
                  byCategory={expenseStatsQuery.data.byCategory}
                  categories={categoriesQuery.data}
                  getCategoryLabel={(category) => getCategoryDisplayName(category, tCategories)}
                  highlightedCategoryId={categoryId}
                  onCategoryClick={(clickedId) => {
                    setCategoryId((current) => toggleCategoryFilter(current, clickedId));
                    setPage(1);
                  }}
                />
              </div>
            )}

            <div className="mb-4 flex flex-wrap gap-3">
              <div className="min-w-[220px] flex-1 space-y-1">
                <label htmlFor="expense-search" className="block text-sm font-medium text-stone-700">
                  {tCommon("search")}
                </label>
                <input
                  id="expense-search"
                  type="search"
                  className={selectClassName}
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder={t("searchPlaceholder")}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="expense-filter-category"
                  className="block text-sm font-medium text-stone-700"
                >
                  {tCommon("category")}
                </label>
                <select
                  id="expense-filter-category"
                  className={selectClassName}
                  value={categoryId}
                  onChange={(event) => {
                    setCategoryId(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">{tCommon("allCategories")}</option>
                  {categoriesQuery.data?.map((category) => (
                    <option key={category.id} value={category.id}>
                      {getCategoryDisplayName(category, tCategories)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="expense-filter-limit" className="block text-sm font-medium text-stone-700">
                  {tCommon("perPage")}
                </label>
                <select
                  id="expense-filter-limit"
                  className={selectClassName}
                  value={limit}
                  onChange={(event) => {
                    setLimit(Number(event.target.value));
                    setPage(1);
                  }}
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                </select>
              </div>
            </div>
            {isLoading && <ListSkeleton />}
            {expensesQuery.isError && (
              <ErrorMessage
                message={getApiErrorMessage(expensesQuery.error)}
                onRetry={() => expensesQuery.refetch()}
              />
            )}
            {expensesQuery.isSuccess && expensesQuery.data.total === 0 && (
              <EmptyState
                title={
                  effectiveParticipantScope === "shared"
                    ? t("noSharedExpensesTitle")
                    : effectiveParticipantScope === "personal"
                      ? t("noPersonalExpensesTitle")
                      : t("noExpensesTitle")
                }
                description={
                  effectiveParticipantScope === "shared"
                    ? t("noSharedExpensesDescription")
                    : effectiveParticipantScope === "personal"
                      ? t("noPersonalExpensesDescription")
                      : t("noExpensesDescription")
                }
                action={
                  canAddExpense ? (
                    <button
                      type="button"
                      className={`${btnPrimary} hidden items-center gap-2 md:inline-flex`}
                      onClick={() => setModalOpen(true)}
                    >
                      <Plus className="h-4 w-4" strokeWidth={2} />
                      {t("newExpense")}
                    </button>
                  ) : undefined
                }
              />
            )}
            {expensesQuery.isSuccess && expenseList.length > 0 && (
              <ul className="space-y-4">
                {expenseList.map((expense) => {
                  const category = categoryById.get(expense.categoryId);
                  const paidByName = tenantNameById.get(expense.paidByTenantId) ?? tCommon("dash");
                  const recurringAction = expense.recurringExpenseId ? (
                    <span className="inline-flex items-center gap-1.5 text-sm text-stone-500">
                      <Repeat className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
                      {tRecurring("isRecurring")}
                    </span>
                  ) : canEdit && canAddExpense ? (
                    <button
                      type="button"
                      className={`${btnSecondary} gap-1.5`}
                      aria-label={tRecurring("makeRecurringFor", { name: expense.description })}
                      onClick={() => setRecurringSource(expense)}
                    >
                      <Repeat className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
                      {tRecurring("makeRecurring")}
                    </button>
                  ) : null;
                  return (
                    <li key={expense.id} className={card}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <p className="min-w-0 flex-1 font-semibold tracking-tight text-stone-900">
                              {expense.description}
                            </p>
                            <p className={`${amount} shrink-0 text-lg`}>
                              {formatCurrency(expense.amount)}
                            </p>
                          </div>
                          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-stone-600">
                            <CategoryBadge
                              name={category?.name ?? tCommon("category")}
                              slug={category?.slug}
                              color={category?.color}
                            />
                            <SplitModeBadge splitMode={expense.splitMode} />
                            <span>{formatDate(expense.date)}</span>
                            <span>
                              · {tCommon("paidByPrefix", { name: paidByName })}
                            </span>
                          </p>
                        </div>
                        {canEdit && (
                        <div className="flex shrink-0 items-start gap-0">
                          <button
                            type="button"
                            onClick={() => setEditingExpense(expense)}
                            className={iconBtn}
                            aria-label={tCommon("editItem", { name: expense.description })}
                          >
                            <Pencil className="h-4 w-4" strokeWidth={2} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                id: expense.id,
                                description: expense.description,
                              })
                            }
                            disabled={deleteExpenseMutation.isPending}
                            className={`${iconBtn} hover:text-negative active:text-negative disabled:opacity-50`}
                            aria-label={tCommon("deleteItem", { name: expense.description })}
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={2} />
                          </button>
                        </div>
                        )}
                      </div>
                      {tenantsQuery.data && tenantsQuery.data.length > 0 && !isSolo && (
                        <ExpenseSplits
                          expense={expense}
                          householdId={householdId}
                          tenants={tenantsQuery.data}
                          expenseFilters={expenseFilters}
                          canEdit={canEdit}
                          recurringAction={recurringAction}
                        />
                      )}
                      {isSolo && recurringAction && (
                        <div className="mt-3 border-t border-border pt-3">{recurringAction}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {expensesQuery.isSuccess && totalExpenses > 0 && (
              <div className="mt-6 space-y-2">
                <nav
                  className="flex flex-wrap items-center justify-center gap-4"
                  aria-label={tNav("expenseListPagination")}
                >
                  <button
                    type="button"
                    className={btnSecondary}
                    disabled={page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    {tCommon("previous")}
                  </button>
                  <span className="text-sm text-stone-600">
                    {tCommon("pageOf", { page, totalPages })}
                  </span>
                  <button
                    type="button"
                    className={btnSecondary}
                    disabled={page >= totalPages}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  >
                    {tCommon("nextPage")}
                  </button>
                </nav>
                <p className="text-center text-sm text-stone-500">
                  {tCommon("showingOf", { shown: expenseList.length, total: totalExpenses })}
                </p>
              </div>
            )}
              </>
            )}
          </section>

        </div>
      )}

      {editingExpense && categoriesQuery.data && (
        <ExpenseEditModal
          expense={editingExpense}
          householdId={householdId}
          categories={categoriesQuery.data}
          tenants={activeTenantsForPickers}
          isSolo={isSolo}
          expenseFilters={expenseFilters}
          open={editingExpense !== null}
          onClose={() => setEditingExpense(null)}
        />
      )}

      {recurringSource && categoriesQuery.data && (
        <MakeRecurringModal
          key={recurringSource.id}
          expense={recurringSource}
          householdId={householdId}
          categories={categoriesQuery.data}
          tenants={activeTenantsForPickers}
          onClose={() => setRecurringSource(null)}
        />
      )}

      <ConfirmModal
        isOpen={pendingDelete !== null}
        title={t("deleteExpenseTitle")}
        message={
          pendingDelete
            ? t("deleteExpenseMessage", { description: pendingDelete.description })
            : ""
        }
        onConfirm={() => {
          if (pendingDelete) {
            deleteExpenseMutation.mutate(pendingDelete.id);
          }
        }}
        onCancel={() => setPendingDelete(null)}
        isLoading={deleteExpenseMutation.isPending}
      />

      {canAddExpense && categoriesQuery.isSuccess && (
        <Modal
          title={t("newExpense")}
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          fullHeightMobile
          size="xl"
        >
          <ExpenseForm
            layout="dialog"
            showHeading={false}
            householdId={householdId}
            categories={categoriesQuery.data ?? []}
            tenants={activeTenantsForPickers}
            isSolo={isSolo}
            onSubmit={handleCreateExpense}
            onCreateCategory={canEdit ? handleCreateCategory : undefined}
            isPending={createExpenseMutation.isPending || createCategoryMutation.isPending}
          />
        </Modal>
      )}

      {canAddExpense && (
        <button
          type="button"
          className={fabButton}
          style={{ bottom: fabBottomOffset }}
          onClick={() => setModalOpen(true)}
          aria-label={t("newExpense")}
        >
          <Plus className="h-6 w-6" strokeWidth={2.5} />
        </button>
      )}
    </div>
  );
}
