import type { Expense } from "@foyer/types";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Landmark } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { ExpenseRow } from "../../components/phone/ExpenseRow.tsx";
import { ExpenseSheets } from "../../components/phone/ExpenseSheets.tsx";
import { PhoneAccountButton } from "../../components/phone/PhoneAccountButton.tsx";
import {
  PhoneBalancesChart,
  PhoneCategoryBars,
  PhoneChartCard,
  PhoneSpendingTrend,
} from "../../components/phone/PhoneCharts.tsx";
import { PhoneMonthPicker, phoneMonthName } from "../../components/phone/PhoneMonthPicker.tsx";
import {
  PhoneAvatar,
  PhoneChevron,
  PhoneEmpty,
  PhoneIconCircle,
  PhoneScreen,
} from "../../components/phone/PhoneUi.tsx";
import {
  phoneAmount,
  phoneBigAmount,
  phoneCard,
  phoneCardTitle,
  phoneLink,
  phoneMuted,
  phoneRow,
} from "../../components/phone/phone-classes.ts";
import { ErrorMessage } from "../../components/ui/ErrorMessage.tsx";
import { Skeleton } from "../../components/ui/Skeleton.tsx";
import { useBankInbox } from "../../hooks/useBankInbox.ts";
import { useFormat } from "../../hooks/useFormat.ts";
import { useHouseholdData } from "../../hooks/useHouseholdData.ts";
import { useRecurringNotice } from "../../hooks/useRecurringNotice.ts";
import {
  getApiErrorMessage,
  getBalances,
  getExpenses,
  getExpenseStats,
  getIncomeStats,
} from "../../lib/api.ts";
import { currentMonthValue } from "../../lib/expense-list-filters.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import { describeSettlement } from "../../lib/settlement-view.ts";
import { computeSuggestedSettlements } from "../../lib/suggested-settlements.ts";

export function PhoneDashboard({ householdId }: { householdId: string }) {
  const { t } = useTranslation("phone");
  const { t: tCommon } = useTranslation("common");
  const { t: tDashboard } = useTranslation("dashboard");
  const { t: tStats } = useTranslation("stats");
  const { t: tBalances } = useTranslation("balances");
  const { t: tBank } = useTranslation("bank");
  const { locale, formatCurrency } = useFormat();
  const navigate = useNavigate();
  const data = useHouseholdData(householdId);
  const { canEdit, isSolo, household, tenantNameById, selfTenantId } = data;
  const inbox = useBankInbox(householdId);
  const [month, setMonth] = useState(currentMonthValue);
  const [opened, setOpened] = useState<Expense | null>(null);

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
  const recentFilters = useMemo(() => ({ page: 1, limit: 5, month }), [month]);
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
  const monthName = phoneMonthName(month, locale);
  const recent = recentQuery.data?.data ?? [];
  const base = `/households/${householdId}`;

  return (
    <PhoneScreen>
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
        <PhoneAccountButton householdId={householdId} data={data} />
      </header>

      {error && <ErrorMessage message={getApiErrorMessage(error)} onRetry={refetchAll} />}

      {isLoading && !error && (
        <>
          <Skeleton className="mx-auto my-4 h-24 w-56" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-80 w-full" />
        </>
      )}

      {!isLoading && !error && stats && (
        <>
          <section className="flex flex-col items-center pt-3 pb-4 text-center">
            <PhoneMonthPicker
              month={month}
              onChange={setMonth}
              label={t(hasIncome ? "leftIn" : "spentIn", { month: monthName })}
            />
            <p className={phoneBigAmount}>
              {formatCurrency(hasIncome ? income.remainingBudget : stats.totalExpenses)}
            </p>
            <p className={`mt-2 text-sm ${phoneMuted}`}>
              {hasIncome
                ? t("spentOf", {
                    spent: formatCurrency(income.totalExpenses),
                    income: formatCurrency(income.totalIncome),
                  })
                : t("expenseCount", { count: stats.expenseCount })}
            </p>
          </section>

          {(!isSolo || inbox.lines.length > 0) && (
            <ul className={`${phoneCard} py-1.5`}>
              {!isSolo &&
                debts.map((debt) => (
                  <li key={debt.key}>
                    <Link to={`${base}/balances`} className={`${phoneRow} min-h-16 py-2`}>
                      <PhoneAvatar name={debt.otherName} />
                      <span className="min-w-0 flex-1 leading-snug font-semibold break-words">
                        {t(debt.textKey, debt.values)}
                      </span>
                      <span
                        className={`${phoneAmount} ${debt.tone === "in" ? "text-primary" : ""}`}
                      >
                        {formatCurrency(debt.suggestion.amount)}
                      </span>
                      <PhoneChevron />
                    </Link>
                  </li>
                ))}
              {!isSolo && debts.length === 0 && (
                <li>
                  <Link to={`${base}/balances`} className={`${phoneRow} min-h-16`}>
                    <PhoneIconCircle>
                      <Check className="h-5 w-5" strokeWidth={2.4} />
                    </PhoneIconCircle>
                    <span className="min-w-0 flex-1 truncate font-semibold">{tBalances("summaryAllSettled")}</span>
                    <PhoneChevron />
                  </Link>
                </li>
              )}
              {inbox.lines.length > 0 && (
                <li>
                  <Link to={`${base}/expenses?view=review`} className={`${phoneRow} min-h-[60px]`}>
                    <PhoneIconCircle>
                      <Landmark className="h-5 w-5" strokeWidth={2} />
                    </PhoneIconCircle>
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {tBank("inboxTitle")}
                    </span>
                    <span className="grid h-7 min-w-7 place-items-center rounded-full bg-[#b4430c] px-2 text-sm font-bold tabular-nums text-white">
                      {inbox.lines.length}
                    </span>
                    <PhoneChevron />
                  </Link>
                </li>
              )}
            </ul>
          )}

          <section className={phoneCard}>
            <div className="flex items-center justify-between gap-3 px-4 pt-2">
              <h2 className={phoneCardTitle}>{t("latestExpenses")}</h2>
              <Link to={`${base}/expenses?month=${month}`} className={phoneLink}>
                {t("seeAll")}
              </Link>
            </div>
            {recent.length === 0 ? (
              <PhoneEmpty title={t("nothingThisMonth")} description={t("addWithPlus")} />
            ) : (
              <ul className="pb-1.5">
                {recent.map((expense) => (
                  <ExpenseRow key={expense.id} expense={expense} data={data} onOpen={setOpened} />
                ))}
              </ul>
            )}
          </section>

          {!canEdit && (
            <>
              {stats.largestExpense && (
                <section className={`${phoneCard} flex items-center gap-3 px-4 py-4`}>
                  <div className="min-w-0 flex-1">
                    <h2 className={`text-[13px] ${phoneMuted}`}>{tDashboard("largestExpense")}</h2>
                    <p className="truncate font-semibold text-stone-900">
                      {stats.largestExpense.description}
                    </p>
                  </div>
                  <span className={phoneAmount}>{formatCurrency(stats.largestExpense.amount)}</span>
                </section>
              )}
              <PhoneChartCard
                title={t("whereMoneyGoes")}
                isEmpty={stats.byCategory.length === 0}
                emptyMessage={tStats("spendingByCategoryEmpty")}
              >
                <PhoneCategoryBars
                  byCategory={stats.byCategory}
                  categories={data.categories}
                  categoryLabel={data.categoryLabel}
                  onSelect={(categoryId) =>
                    navigate(`${base}/expenses?month=${month}&categoryId=${categoryId}`)
                  }
                />
              </PhoneChartCard>
              <PhoneSpendingTrend trend={stats.trend} month={month} />
              {!isSolo && (
                <PhoneBalancesChart
                  balances={balancesQuery.data ?? []}
                  nameOf={(id) => tenantNameById.get(id)}
                />
              )}
            </>
          )}
        </>
      )}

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
