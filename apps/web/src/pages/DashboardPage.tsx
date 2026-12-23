import type { Expense } from "@foyer/types";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Landmark } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ExpenseRow } from "../components/app/ExpenseRow.tsx";
import { ExpenseSheets } from "../components/app/ExpenseSheets.tsx";
import { AccountMenu } from "../components/app/AccountMenu.tsx";
import {
  BalancesChart,
  CategoryBars,
  ChartCard,
  SpendingTrend,
} from "../components/app/Charts.tsx";
import { MonthPicker, monthName } from "../components/app/MonthPicker.tsx";
import {
  Avatar,
  Columns,
  ScreenHeader,
  RowChevron,
  EmptyNote,
  IconCircle,
  Screen,
} from "../components/app/ScreenUi.tsx";
import {
  rowAmount,
  bigAmount,
  panel,
  panelTitle,
  smallQuietButton,
  textLink,
  mutedText,
  listRow,
} from "../components/app/screen-classes.ts";
import { SettlementSheet } from "../components/app/SettlementSheet.tsx";
import { ErrorMessage } from "../components/ui/ErrorMessage.tsx";
import { Skeleton } from "../components/ui/Skeleton.tsx";
import { useBankInbox } from "../hooks/useBankInbox.ts";
import { useFormat } from "../hooks/useFormat.ts";
import { useHouseholdData } from "../hooks/useHouseholdData.ts";
import { useIsDesktop } from "../hooks/useIsDesktop.ts";
import { useRecurringNotice } from "../hooks/useRecurringNotice.ts";
import {
  getApiErrorMessage,
  getBalances,
  getExpenses,
  getExpenseStats,
  getIncomeStats,
} from "../lib/api.ts";
import { currentMonthValue } from "../lib/expense-list-filters.ts";
import { queryKeys } from "../lib/query-keys.ts";
import { describeSettlement } from "../lib/settlement-view.ts";
import {
  computeSuggestedSettlements,
  type SuggestedSettlement,
} from "../lib/suggested-settlements.ts";

function Dashboard({ householdId }: { householdId: string }) {
  const { t } = useTranslation("app");
  const { t: tCommon } = useTranslation("common");
  const { t: tDashboard } = useTranslation("dashboard");
  const { t: tStats } = useTranslation("stats");
  const { t: tIncome } = useTranslation("income");
  const { t: tBalances } = useTranslation("balances");
  const { t: tBank } = useTranslation("bank");
  const { locale, formatCurrency } = useFormat();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const data = useHouseholdData(householdId);
  const { canEdit, isSolo, household, tenantNameById, selfTenantId } = data;
  const inbox = useBankInbox(householdId);
  const [month, setMonth] = useState(currentMonthValue);
  const [opened, setOpened] = useState<Expense | null>(null);
  const [settling, setSettling] = useState<SuggestedSettlement | null>(null);

  const statsQuery = useQuery({
    queryKey: queryKeys.expenseStats(householdId, month),
    queryFn: () => getExpenseStats(householdId, month),
  });
  const incomeQuery = useQuery({
    queryKey: queryKeys.incomeStats(householdId, month),
    queryFn: () => getIncomeStats(householdId, month),
    enabled: canEdit,
  });
  const balancesQuery = useQuery({
    queryKey: queryKeys.balances(householdId),
    queryFn: () => getBalances(householdId),
  });
  const recentFilters = useMemo(
    () => ({ page: 1, limit: isDesktop ? 8 : 5, month }),
    [isDesktop, month],
  );
  const recentQuery = useQuery({
    queryKey: queryKeys.expenses(householdId, recentFilters),
    queryFn: () => getExpenses(householdId, recentFilters),
  });
  useRecurringNotice(householdId, recentQuery.data?.recurringGeneratedCount ?? 0);

  const error =
    data.error ??
    statsQuery.error ??
    incomeQuery.error ??
    balancesQuery.error ??
    recentQuery.error;
  const isLoading =
    data.isLoading ||
    statsQuery.isLoading ||
    incomeQuery.isLoading ||
    balancesQuery.isLoading ||
    recentQuery.isLoading;

  const refetchAll = () => {
    data.refetch();
    void statsQuery.refetch();
    void balancesQuery.refetch();
    void recentQuery.refetch();
    if (canEdit) {
      void incomeQuery.refetch();
    }
  };

  const debts = useMemo(
    () =>
      computeSuggestedSettlements(balancesQuery.data ?? []).map((suggestion) =>
        describeSettlement(
          suggestion,
          selfTenantId,
          (id) => tenantNameById.get(id) ?? tCommon("unknown"),
        ),
      ),
    [balancesQuery.data, selfTenantId, tCommon, tenantNameById],
  );

  const stats = statsQuery.data;
  const income = incomeQuery.data;
  const hasIncome = income !== undefined && income.totalIncome > 0;
  const name = monthName(month, locale);
  const recent = recentQuery.data?.data ?? [];
  const base = `/households/${householdId}`;

  const bigNumber = (
    <>
      <MonthPicker
        month={month}
        onChange={setMonth}
        label={t(hasIncome ? "leftIn" : "spentIn", { month: name })}
      />
      <p className={bigAmount}>
        {formatCurrency(hasIncome ? income.remainingBudget : (stats?.totalExpenses ?? 0))}
      </p>
    </>
  );

  const toDo = (!isSolo || inbox.lines.length > 0) && (
    <ul className={`${panel} py-1.5`}>
      {!isSolo &&
        debts.map((debt) => (
          <li key={debt.key} className="desk:pb-2">
            <Link to={`${base}/balances`} className={`${listRow} min-h-16 py-2`}>
              <Avatar name={debt.otherName} />
              <span className="min-w-0 flex-1 leading-snug font-semibold break-words">
                {t(debt.textKey, debt.values)}
              </span>
              <span className={`${rowAmount} ${debt.tone === "in" ? "text-primary" : ""}`}>
                {formatCurrency(debt.suggestion.amount)}
              </span>
              <RowChevron />
            </Link>
            {isDesktop && canEdit && (
              <button
                type="button"
                className={`${smallQuietButton} ml-[72px]`}
                onClick={() => setSettling(debt.suggestion)}
              >
                {tCommon("markAsPaid")}
              </button>
            )}
          </li>
        ))}
      {!isSolo && debts.length === 0 && (
        <li>
          <Link to={`${base}/balances`} className={`${listRow} min-h-16`}>
            <IconCircle>
              <Check className="h-5 w-5" strokeWidth={2.4} />
            </IconCircle>
            <span className="min-w-0 flex-1 truncate font-semibold">
              {tBalances("summaryAllSettled")}
            </span>
            <RowChevron />
          </Link>
        </li>
      )}
      {inbox.lines.length > 0 && (
        <li>
          <Link to={`${base}/expenses?view=review`} className={`${listRow} min-h-[60px]`}>
            <IconCircle>
              <Landmark className="h-5 w-5" strokeWidth={2} />
            </IconCircle>
            <span className="min-w-0 flex-1 truncate font-semibold">{tBank("inboxTitle")}</span>
            <span className="grid h-7 min-w-7 place-items-center rounded-full bg-[#b4430c] px-2 text-sm font-bold tabular-nums text-white">
              {inbox.lines.length}
            </span>
            <RowChevron />
          </Link>
        </li>
      )}
    </ul>
  );

  const latest = (
    <section className={panel}>
      <div className="flex items-center justify-between gap-3 px-4 pt-2 desk:px-5 desk:pt-3">
        <h2 className={panelTitle}>{t("latestExpenses")}</h2>
        <Link to={`${base}/expenses?month=${month}`} className={textLink}>
          {t("seeAll")}
        </Link>
      </div>
      {recent.length === 0 ? (
        <EmptyNote
          title={t("nothingThisMonth")}
          description={t(isDesktop ? "addWithButton" : "addWithPlus")}
        />
      ) : (
        <ul className="pb-1.5 desk:pb-3">
          {recent.map((expense) => (
            <ExpenseRow key={expense.id} expense={expense} data={data} onOpen={setOpened} />
          ))}
        </ul>
      )}
    </section>
  );

  const categories = stats && (
    <ChartCard
      title={t("whereMoneyGoes")}
      isEmpty={stats.byCategory.length === 0}
      emptyMessage={tStats("spendingByCategoryEmpty")}
    >
      <CategoryBars
        byCategory={stats.byCategory}
        categories={data.categories}
        categoryLabel={data.categoryLabel}
        onSelect={(categoryId) =>
          navigate(`${base}/expenses?month=${month}&categoryId=${categoryId}`)
        }
      />
    </ChartCard>
  );
  const trend = stats && <SpendingTrend trend={stats.trend} month={month} />;
  const balancesChart = !isSolo && (
    <BalancesChart
      balances={balancesQuery.data ?? []}
      nameOf={(id) => tenantNameById.get(id)}
    />
  );

  const figures: { label: string; value: ReactNode; note?: string }[] = stats
    ? [
        ...(hasIncome
          ? [
              { label: tIncome("income"), value: formatCurrency(income.totalIncome) },
              { label: t("spent"), value: formatCurrency(income.totalExpenses) },
            ]
          : []),
        { label: tStats("expenseCount"), value: stats.expenseCount },
        ...(stats.largestExpense
          ? [
              {
                label: tDashboard("largestExpense"),
                value: formatCurrency(stats.largestExpense.amount),
                note: stats.largestExpense.description,
              },
            ]
          : []),
      ]
    : [];

  const phoneLayout = stats && (
    <>
      <section className="flex flex-col items-center pt-3 pb-4 text-center">
        {bigNumber}
        <p className={`mt-2 text-sm ${mutedText}`}>
          {hasIncome
            ? t("spentOf", {
                spent: formatCurrency(income.totalExpenses),
                income: formatCurrency(income.totalIncome),
              })
            : t("expenseCount", { count: stats.expenseCount })}
        </p>
      </section>
      {toDo}
      {latest}
      {/* The budget tab holds the charts, but a guest cannot open it. */}
      {!canEdit && (
        <>
          {stats.largestExpense && (
            <section className={`${panel} flex items-center gap-3 px-4 py-4`}>
              <div className="min-w-0 flex-1">
                <h2 className={`text-[13px] ${mutedText}`}>{tDashboard("largestExpense")}</h2>
                <p className="truncate font-semibold text-stone-900">
                  {stats.largestExpense.description}
                </p>
              </div>
              <span className={rowAmount}>{formatCurrency(stats.largestExpense.amount)}</span>
            </section>
          )}
          {categories}
          {trend}
          {balancesChart}
        </>
      )}
    </>
  );

  const desktopLayout = (
    <Columns
      main={
        <>
          <section className={`${panel} px-7 pt-5 pb-6`}>
            {bigNumber}
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 border-t border-[#efede7] pt-4">
              {figures.map((figure) => (
                <div key={figure.label} className="min-w-0">
                  <dt className={`text-[13px] ${mutedText}`}>{figure.label}</dt>
                  <dd className="text-[17px] font-bold tabular-nums text-stone-900">
                    {figure.value}
                    {figure.note && (
                      <span className={`ml-2 text-sm font-medium ${mutedText}`}>{figure.note}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          {latest}
          {trend}
        </>
      }
      side={
        <>
          {toDo}
          {categories}
          {balancesChart}
        </>
      }
    />
  );

  return (
    <Screen>
      {isDesktop ? (
        <ScreenHeader title={t("home")} />
      ) : (
        <header className="flex min-h-11 items-center justify-between gap-3">
          <h1 className="min-w-0">
            <Link
              to="/households"
              aria-label={t("switchHousehold", { name: household?.name ?? "" })}
              className="flex min-h-11 items-center gap-1 text-base font-bold text-stone-900 active:opacity-70"
            >
              <span className="truncate">{household?.name}</span>
              <ChevronDown className="h-4 w-4 shrink-0" strokeWidth={2.4} aria-hidden />
            </Link>
          </h1>
          <AccountMenu householdId={householdId} data={data} />
        </header>
      )}

      {error && <ErrorMessage message={getApiErrorMessage(error)} onRetry={refetchAll} />}

      {isLoading && !error && (
        <>
          <Skeleton className="mx-auto my-4 h-24 w-56 desk:my-0 desk:h-44 desk:w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-80 w-full" />
        </>
      )}

      {!isLoading && !error && (isDesktop ? desktopLayout : phoneLayout)}

      {opened && (
        <ExpenseSheets
          key={opened.id}
          expense={opened}
          householdId={householdId}
          data={data}
          onClose={() => setOpened(null)}
        />
      )}
      {settling && (
        <SettlementSheet
          householdId={householdId}
          data={data}
          suggestion={settling}
          onClose={() => setSettling(null)}
        />
      )}
    </Screen>
  );
}

export function DashboardPage() {
  const { id = "" } = useParams<{ id: string }>();
  return <Dashboard key={id} householdId={id} />;
}
