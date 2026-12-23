import type { Expense } from "@foyer/types";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { Landmark, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CategoryIcon } from "../../components/phone/CategoryIcon.tsx";
import { ExpenseRow } from "../../components/phone/ExpenseRow.tsx";
import { ExpenseSheets } from "../../components/phone/ExpenseSheets.tsx";
import { PhoneBankReview } from "../../components/phone/PhoneBankReview.tsx";
import { PhoneCategoryBars } from "../../components/phone/PhoneCharts.tsx";
import { PhoneMonthPicker, phoneMonthName } from "../../components/phone/PhoneMonthPicker.tsx";
import {
  PhoneChevron,
  PhoneEmpty,
  PhoneHeader,
  PhoneIconCircle,
  PhoneScreen,
  PhoneSegmented,
} from "../../components/phone/PhoneUi.tsx";
import {
  phoneCard,
  phoneMuted,
  phoneQuiet,
  phoneRoundButton,
  phoneRow,
} from "../../components/phone/phone-classes.ts";
import { RecurringExpensesSection } from "../../components/expenses/RecurringExpensesSection.tsx";
import { ErrorMessage } from "../../components/ui/ErrorMessage.tsx";
import { Modal } from "../../components/ui/Modal.tsx";
import { Skeleton } from "../../components/ui/Skeleton.tsx";
import { useBankInbox } from "../../hooks/useBankInbox.ts";
import { useFormat } from "../../hooks/useFormat.ts";
import { useHouseholdData } from "../../hooks/useHouseholdData.ts";
import { useRecurringNotice } from "../../hooks/useRecurringNotice.ts";
import { getApiErrorMessage, getExpenses, getExpenseStats } from "../../lib/api.ts";
import { currentMonthValue, type ParticipantScope } from "../../lib/expense-list-filters.ts";
import { exportExpensesToCSV, getCsvHeaders, slugifyHouseholdName } from "../../lib/export.ts";
import { fetchMatchingExpenses } from "../../lib/fetch-matching-expenses.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import { showMutationError } from "../../lib/toast.ts";

const PAGE_SIZE = 20;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const VIEWS = ["all", "shared", "personal", "recurring", "review"] as const;
type View = (typeof VIEWS)[number];

const EMPTY_TEXT: Record<ParticipantScope, { title: string; description: string }> = {
  all: { title: "nothingThisMonth", description: "addWithPlus" },
  shared: { title: "noShared", description: "tryAnotherView" },
  personal: { title: "noPersonal", description: "tryAnotherView" },
};

export function PhoneExpenses({ householdId }: { householdId: string }) {
  const { t } = useTranslation("phone");
  const { t: tExpenses } = useTranslation("expenses");
  const { t: tCommon } = useTranslation("common");
  const { t: tNav } = useTranslation("nav");
  const { t: tBank } = useTranslation("bank");
  const { t: tExport } = useTranslation("export");
  const { locale, formatCurrency } = useFormat();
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
    return <PhoneBankReview householdId={householdId} data={data} />;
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

  return (
    <PhoneScreen>
      <PhoneHeader
        title={tExpenses("title")}
        actions={
          showsList && (
            <>
              <button
                type="button"
                className={phoneRoundButton}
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
                className={phoneRoundButton}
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

      <PhoneSegmented
        label={tExpenses("participantScopeLabel")}
        options={viewOptions}
        value={isSolo && view !== "recurring" ? "all" : view === "review" ? "all" : view}
        onChange={(next) => setParam("view", next === "all" ? "" : next)}
      />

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

      {showsList && (
        <>
          {searchOpen && (
            <input
              type="search"
              enterKeyHint="search"
              autoFocus
              className="min-h-12 w-full rounded-full border-0 bg-surface px-5 text-base text-stone-900 placeholder:text-[#6b645f] focus:ring-2 focus:ring-primary focus:outline-none"
              placeholder={tExpenses("searchPlaceholder")}
              aria-label={tCommon("search")}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          )}

          <div className="flex min-h-11 items-center justify-between gap-3 px-1">
            <PhoneMonthPicker month={month} onChange={(next) => setParam("month", next)} />
            {!isLoading && !error && (
              <p className={`text-right text-sm tabular-nums ${phoneMuted}`} aria-live="polite">
                {shownAmount !== undefined && (
                  <strong className="font-bold text-stone-900">
                    {formatCurrency(shownAmount)}
                  </strong>
                )}
                {shownAmount !== undefined && " · "}
                <span className="whitespace-nowrap">{t("expenseCount", { count: total })}</span>
              </p>
            )}
          </div>

          {category && (
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-stone-900 py-1 pr-3 pl-4 text-sm font-semibold text-white active:opacity-80"
              aria-label={t("removeFilter", { name: categoryLabel(category) })}
              onClick={() => setParam("categoryId", "")}
            >
              {categoryLabel(category)}
              <X className="h-4 w-4" strokeWidth={2.4} aria-hidden />
            </button>
          )}

          {inbox.lines.length > 0 && !isFiltered && (
            <Link
              to={`/households/${householdId}/expenses?view=review`}
              className={`${phoneCard} ${phoneRow} min-h-[60px]`}
            >
              <PhoneIconCircle>
                <Landmark className="h-5 w-5" strokeWidth={2} />
              </PhoneIconCircle>
              <span className="min-w-0 flex-1 truncate font-semibold">{tBank("inboxTitle")}</span>
              <span className="grid h-7 min-w-7 place-items-center rounded-full bg-[#b4430c] px-2 text-sm font-bold tabular-nums text-white">
                {inbox.lines.length}
              </span>
              <PhoneChevron />
            </Link>
          )}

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
            <section className={phoneCard}>
              <PhoneEmpty
                title={t(isFiltered ? "noResult" : EMPTY_TEXT[scope].title, {
                  month: phoneMonthName(month, locale),
                })}
                description={t(isFiltered ? "noResultHint" : EMPTY_TEXT[scope].description)}
              />
            </section>
          )}

          {!isLoading && !error && expenses.length > 0 && (
            <>
              <ul className={`${phoneCard} py-1.5`}>
                {expenses.map((expense) => (
                  <ExpenseRow key={expense.id} expense={expense} data={data} onOpen={setOpened} />
                ))}
              </ul>
              {listQuery.hasNextPage && (
                <>
                  <p className={`text-center text-[13px] ${phoneMuted}`}>
                    {tCommon("showingOf", { shown: expenses.length, total })}
                  </p>
                  <button
                    type="button"
                    className={phoneQuiet}
                    disabled={listQuery.isFetchingNextPage}
                    onClick={() => void listQuery.fetchNextPage()}
                  >
                    {listQuery.isFetchingNextPage ? tCommon("loading") : t("showMore")}
                  </button>
                </>
              )}
              <button
                type="button"
                className="mx-auto inline-flex min-h-11 items-center px-4 text-sm font-bold text-primary active:opacity-70 disabled:opacity-50"
                disabled={exportMutation.isPending}
                onClick={() => exportMutation.mutate()}
              >
                {tExpenses("exportCsv")}
              </button>
            </>
          )}
        </>
      )}

      <Modal
        title={t("filterByCategory")}
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
      >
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
        <PhoneCategoryBars
          byCategory={stats?.byCategory ?? []}
          categories={categories}
          categoryLabel={categoryLabel}
          selectedId={categoryId}
          onSelect={(id) => {
            setParam("categoryId", id === categoryId ? "" : id);
            setFilterOpen(false);
          }}
        />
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
    </PhoneScreen>
  );
}
