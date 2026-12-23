import type { Expense } from "@foyer/types";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { Landmark, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CategoryIcon } from "../components/app/CategoryIcon.tsx";
import { ExpenseRow } from "../components/app/ExpenseRow.tsx";
import { ExpenseSheets } from "../components/app/ExpenseSheets.tsx";
import { BankReview } from "../components/app/BankReview.tsx";
import { CategoryBars, ChartCard } from "../components/app/Charts.tsx";
import { MonthPicker, monthName } from "../components/app/MonthPicker.tsx";
import {
  Columns,
  EmptyNote,
  IconCircle,
  RowChevron,
  Screen,
  ScreenHeader,
  Segmented,
} from "../components/app/ScreenUi.tsx";
import {
  listRow,
  mutedText,
  panel,
  quietButton,
  roundButton,
  searchField,
  textLink,
} from "../components/app/screen-classes.ts";
import { RecurringExpensesSection } from "../components/expenses/RecurringExpensesSection.tsx";
import { ErrorMessage } from "../components/ui/ErrorMessage.tsx";
import { Modal } from "../components/ui/Modal.tsx";
import { Skeleton } from "../components/ui/Skeleton.tsx";
import { useBankInbox } from "../hooks/useBankInbox.ts";
import { useFormat } from "../hooks/useFormat.ts";
import { useHouseholdData } from "../hooks/useHouseholdData.ts";
import { useIsDesktop } from "../hooks/useIsDesktop.ts";
import { useRecurringNotice } from "../hooks/useRecurringNotice.ts";
import { getApiErrorMessage, getExpenses, getExpenseStats } from "../lib/api.ts";
import { currentMonthValue, type ParticipantScope } from "../lib/expense-list-filters.ts";
import { exportExpensesToCSV, getCsvHeaders, slugifyHouseholdName } from "../lib/export.ts";
import { fetchMatchingExpenses } from "../lib/fetch-matching-expenses.ts";
import { queryKeys } from "../lib/query-keys.ts";
import { showMutationError } from "../lib/toast.ts";

const PAGE_SIZE = 20;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const VIEWS = ["all", "shared", "personal", "recurring", "review"] as const;
type View = (typeof VIEWS)[number];

const EMPTY_TEXT: Record<ParticipantScope, { title: string; description: string }> = {
  all: { title: "nothingThisMonth", description: "addWithPlus" },
  shared: { title: "noShared", description: "tryAnotherView" },
  personal: { title: "noPersonal", description: "tryAnotherView" },
};

function Expenses({ householdId }: { householdId: string }) {
  const { t } = useTranslation("app");
  const { t: tExpenses } = useTranslation("expenses");
  const { t: tCommon } = useTranslation("common");
  const { t: tNav } = useTranslation("nav");
  const { t: tBank } = useTranslation("bank");
  const { t: tExport } = useTranslation("export");
  const { locale, formatCurrency } = useFormat();
  const isDesktop = useIsDesktop();
  const data = useHouseholdData(householdId);
  const { isSolo, canEdit, household, categories, categoryById, categoryLabel, tenantNameById } =
    data;
  const inbox = useBankInbox(householdId);

  // The address holds what is shown, so going back finds the same list.
  const [params, setParams] = useSearchParams();
  const monthParam = params.get("month") ?? "";
  const month = MONTH_PATTERN.test(monthParam) ? monthParam : currentMonthValue();
  const categoryId = params.get("categoryId") ?? "";
  const view = VIEWS.find((value) => value === params.get("view")) ?? "all";
  const scope: ParticipantScope =
    isSolo || view === "recurring" || view === "review" ? "all" : view;

  const setParam = (key: "month" | "categoryId" | "view", value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === "") {
          next.delete(key);
        } else {
          next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [opened, setOpened] = useState<Expense | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const filters = useMemo(
    () => ({
      month,
      participantScope: scope,
      ...(categoryId !== "" && { categoryId }),
      ...(search !== "" && { search }),
    }),
    [categoryId, month, scope, search],
  );
  const showsList = view !== "recurring" && view !== "review";

  const listQuery = useInfiniteQuery({
    queryKey: queryKeys.expensePages(householdId, { ...filters, limit: PAGE_SIZE }),
    queryFn: ({ pageParam }) =>
      getExpenses(householdId, { ...filters, page: pageParam, limit: PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.length < last.totalPages ? pages.length + 1 : undefined),
    enabled: showsList && !data.isLoading,
  });
  const statsQuery = useQuery({
    queryKey: queryKeys.expenseStats(householdId, month, scope),
    queryFn: () => getExpenseStats(householdId, month, scope),
    enabled: showsList && !data.isLoading,
  });
  useRecurringNotice(householdId, listQuery.data?.pages[0]?.recurringGeneratedCount ?? 0);

  const exportMutation = useMutation({
    mutationFn: () => fetchMatchingExpenses(householdId, filters),
    onSuccess: (expenses) => {
      const slug = slugifyHouseholdName(household?.name ?? tExport("defaultHouseholdSlug"));
      exportExpensesToCSV(
        expenses,
        `expenses-${slug}-${month}.csv`,
        {
          categoryNameById: new Map(
            categories.map((category) => [category.id, categoryLabel(category)]),
          ),
          tenantNameById,
        },
        getCsvHeaders(tExport),
        data.tenants,
        tExport,
      );
      toast.success(tExport("csvExported", { count: expenses.length }));
    },
    onError: showMutationError,
  });

  if (view === "review" && inbox.enabled) {
    return <BankReview householdId={householdId} data={data} />;
  }

  const expenses = listQuery.data?.pages.flatMap((page) => page.data) ?? [];
  const total = listQuery.data?.pages[0]?.total ?? 0;
  const stats = statsQuery.data;
  const category = categoryById.get(categoryId);
  const isFiltered = categoryId !== "" || search !== "";
  const categoryStat = stats?.byCategory.find((row) => row.categoryId === categoryId);
  const shownAmount =
    search !== "" ? undefined : categoryId !== "" ? (categoryStat?.amount ?? 0) : stats?.totalExpenses;
  const error = data.error ?? listQuery.error ?? statsQuery.error;
  const isLoading = data.isLoading || listQuery.isLoading || statsQuery.isLoading;

  const viewOptions: { value: View; label: string }[] = [
    ...(isSolo
      ? [{ value: "all" as const, label: tNav("expensesTab") }]
      : (["all", "shared", "personal"] as const).map((value) => ({
          value,
          label: tExpenses(`participantScope.${value}`),
        }))),
    { value: "recurring", label: tNav("recurringTab") },
  ];
  const closeSearch = () => {
    setSearchOpen(false);
    setSearchInput("");
    setSearch("");
  };

  const viewChoice = (
    <Segmented
      label={tExpenses("participantScopeLabel")}
      options={viewOptions}
      value={view === "recurring" ? view : scope}
      onChange={(next) => setParam("view", next === "all" ? "" : next)}
    />
  );

  const searchInputField = (
    <input
      type="search"
      enterKeyHint="search"
      autoFocus={!isDesktop}
      className={searchField}
      placeholder={tExpenses("searchPlaceholder")}
      aria-label={tCommon("search")}
      value={searchInput}
      onChange={(event) => setSearchInput(event.target.value)}
    />
  );

  const monthAndTotal = (
    <div className="flex min-h-11 items-center justify-between gap-3 px-1 desk:gap-5">
      <MonthPicker month={month} onChange={(next) => setParam("month", next)} />
      {!isLoading && !error && (
        <p className={`text-right text-sm tabular-nums ${mutedText}`} aria-live="polite">
          {shownAmount !== undefined && (
            <strong className="font-bold text-stone-900">{formatCurrency(shownAmount)}</strong>
          )}
          {shownAmount !== undefined && " · "}
          <span className="whitespace-nowrap">{t("expenseCount", { count: total })}</span>
        </p>
      )}
    </div>
  );

  const removeFilter = category && (
    <button
      type="button"
      className="inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-stone-900 py-1 pr-3 pl-4 text-sm font-semibold text-white hover:opacity-90 active:opacity-80"
      aria-label={t("removeFilter", { name: categoryLabel(category) })}
      onClick={() => setParam("categoryId", "")}
    >
      {categoryLabel(category)}
      <X className="h-4 w-4" strokeWidth={2.4} aria-hidden />
    </button>
  );

  const toReview = inbox.lines.length > 0 && (isDesktop || !isFiltered) && (
    <Link
      to={`/households/${householdId}/expenses?view=review`}
      className={`${panel} ${listRow} min-h-[60px]`}
    >
      <IconCircle>
        <Landmark className="h-5 w-5" strokeWidth={2} />
      </IconCircle>
      <span className="min-w-0 flex-1 truncate font-semibold">{tBank("inboxTitle")}</span>
      <span className="grid h-7 min-w-7 place-items-center rounded-full bg-[#b4430c] px-2 text-sm font-bold tabular-nums text-white">
        {inbox.lines.length}
      </span>
      <RowChevron />
    </Link>
  );

  const list = (
    <>
      {error && (
        <ErrorMessage
          message={getApiErrorMessage(error)}
          onRetry={() => {
            data.refetch();
            void listQuery.refetch();
            void statsQuery.refetch();
          }}
        />
      )}
      {isLoading && !error && <Skeleton className="h-96 w-full" />}

      {!isLoading && !error && expenses.length === 0 && (
        <section className={panel}>
          <EmptyNote
            title={t(isFiltered ? "noResult" : EMPTY_TEXT[scope].title, {
              month: monthName(month, locale),
            })}
            description={t(
              isFiltered
                ? "noResultHint"
                : scope === "all" && isDesktop
                  ? "addWithButton"
                  : EMPTY_TEXT[scope].description,
            )}
          />
        </section>
      )}

      {!isLoading && !error && expenses.length > 0 && (
        <>
          <ul className={`${panel} py-1.5 desk:py-3`}>
            {expenses.map((expense) => (
              <ExpenseRow key={expense.id} expense={expense} data={data} onOpen={setOpened} />
            ))}
          </ul>
          {listQuery.hasNextPage && (
            <>
              <p className={`text-center text-[13px] ${mutedText}`}>
                {tCommon("showingOf", { shown: expenses.length, total })}
              </p>
              <button
                type="button"
                className={quietButton}
                disabled={listQuery.isFetchingNextPage}
                onClick={() => void listQuery.fetchNextPage()}
              >
                {listQuery.isFetchingNextPage ? tCommon("loading") : t("showMore")}
              </button>
            </>
          )}
          <button
            type="button"
            className={`${textLink} mx-auto px-4`}
            disabled={exportMutation.isPending}
            onClick={() => exportMutation.mutate()}
          >
            {tExpenses("exportCsv")}
          </button>
        </>
      )}
    </>
  );

  const categoryChoice = (onChosen?: () => void) => (
    <CategoryBars
      byCategory={stats?.byCategory ?? []}
      categories={categories}
      categoryLabel={categoryLabel}
      selectedId={categoryId}
      onSelect={(id) => {
        setParam("categoryId", id === categoryId ? "" : id);
        onChosen?.();
      }}
    />
  );

  const phoneHeader = (
    <ScreenHeader
      title={tExpenses("title")}
      actions={
        showsList && (
          <>
            <button
              type="button"
              className={roundButton}
              aria-expanded={searchOpen}
              aria-label={searchOpen ? t("closeSearch") : tCommon("search")}
              onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
            >
              {searchOpen ? (
                <X className="h-5 w-5" strokeWidth={2.2} aria-hidden />
              ) : (
                <Search className="h-5 w-5" strokeWidth={2.2} aria-hidden />
              )}
            </button>
            <button
              type="button"
              className={roundButton}
              aria-haspopup="dialog"
              aria-label={t("filterByCategory")}
              onClick={() => setFilterOpen(true)}
            >
              <SlidersHorizontal className="h-5 w-5" strokeWidth={2.2} aria-hidden />
            </button>
          </>
        )
      }
    />
  );

  return (
    <Screen>
      {isDesktop ? (
        <ScreenHeader
          title={tExpenses("title")}
          actions={showsList && <div className="w-[340px] xl:w-[380px]">{searchInputField}</div>}
        />
      ) : (
        phoneHeader
      )}

      {isDesktop ? (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-2">
          {viewChoice}
          {showsList && monthAndTotal}
        </div>
      ) : (
        viewChoice
      )}

      {!showsList && data.error && (
        <ErrorMessage message={getApiErrorMessage(data.error)} onRetry={data.refetch} />
      )}
      {!showsList && !data.isLoading && !data.error && (
        <RecurringExpensesSection
          householdId={householdId}
          categories={categories}
          tenants={data.activeTenants}
          canEdit={canEdit}
        />
      )}

      {showsList &&
        (isDesktop ? (
          <Columns
            main={
              <>
                {removeFilter}
                {list}
              </>
            }
            side={
              <>
                {toReview}
                {stats && (
                  <ChartCard
                    title={t("whereMoneyGoes")}
                    isEmpty={stats.byCategory.length === 0}
                    emptyMessage={t("nothingThisMonth")}
                  >
                    {categoryChoice()}
                  </ChartCard>
                )}
              </>
            }
          />
        ) : (
          <>
            {searchOpen && searchInputField}
            {monthAndTotal}
            {removeFilter}
            {toReview}
            {list}
          </>
        ))}

      <Modal title={t("filterByCategory")} open={filterOpen} onClose={() => setFilterOpen(false)}>
        <button
          type="button"
          aria-pressed={categoryId === ""}
          onClick={() => {
            setParam("categoryId", "");
            setFilterOpen(false);
          }}
          className={`mb-2 flex min-h-[60px] w-full items-center gap-3 rounded-2xl text-left font-semibold text-stone-900 active:bg-stone-100 ${
            categoryId === "" ? "bg-[#efede7] px-2" : ""
          }`}
        >
          <CategoryIcon category={undefined} />
          <span className="flex-1">{tCommon("allCategories")}</span>
          {stats && (
            <span className="font-bold tabular-nums">{formatCurrency(stats.totalExpenses)}</span>
          )}
        </button>
        {categoryChoice(() => setFilterOpen(false))}
      </Modal>

      {opened && (
        <ExpenseSheets
          key={opened.id}
          expense={opened}
          householdId={householdId}
          data={data}
          onClose={() => setOpened(null)}
        />
      )}
    </Screen>
  );
}

export function ExpensesPage() {
  const { id = "" } = useParams<{ id: string }>();
  return <Expenses key={id} householdId={id} />;
}
