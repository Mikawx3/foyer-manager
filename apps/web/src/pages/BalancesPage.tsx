import type { TenantBalance } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { BalancesChart, CategoryBars, ChartCard } from "../components/app/Charts.tsx";
import { MonthPicker } from "../components/app/MonthPicker.tsx";
import {
  Avatar,
  Columns,
  EmptyNote,
  Screen,
  ScreenHeader,
  Segmented,
} from "../components/app/ScreenUi.tsx";
import { SettlementSheet } from "../components/app/SettlementSheet.tsx";
import {
  bigAmount,
  mainButton,
  mutedText,
  panel,
  panelTitle,
  rowAmount,
  smallButton,
  smallQuietButton,
} from "../components/app/screen-classes.ts";
import { ErrorMessage } from "../components/ui/ErrorMessage.tsx";
import { Skeleton } from "../components/ui/Skeleton.tsx";
import { useFormat } from "../hooks/useFormat.ts";
import { useHouseholdData } from "../hooks/useHouseholdData.ts";
import { useIsDesktop } from "../hooks/useIsDesktop.ts";
import {
  deleteSettlement,
  getApiErrorMessage,
  getBalances,
  getExpenseStats,
  getSettlements,
} from "../lib/api.ts";
import { currentMonthValue } from "../lib/expense-list-filters.ts";
import { formatShortDate } from "../lib/format.ts";
import { invalidateAmounts } from "../lib/invalidate-household.ts";
import { queryKeys } from "../lib/query-keys.ts";
import { describeSettlement } from "../lib/settlement-view.ts";
import {
  computeSuggestedSettlements,
  type SuggestedSettlement,
} from "../lib/suggested-settlements.ts";
import { mutationToastHandlers } from "../lib/toast.ts";

const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000;

type OpenSheet = { suggestion: SuggestedSettlement | null } | null;

function Balances({ householdId }: { householdId: string }) {
  const { t } = useTranslation("app");
  const { t: tBalances } = useTranslation("balances");
  const { t: tCommon } = useTranslation("common");
  const { t: tToast } = useTranslation("toast");
  const { locale, formatCurrency } = useFormat();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const queryClient = useQueryClient();
  const data = useHouseholdData(householdId);
  const { canEdit, isSolo, household, selfTenantId, tenantNameById, activeTenants } = data;

  const [period, setPeriod] = useState<"all" | "current">("all");
  const [month, setMonth] = useState(currentMonthValue);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sheet, setSheet] = useState<OpenSheet>(null);

  const balancesQuery = useQuery({
    queryKey: queryKeys.balances(householdId, period),
    queryFn: () => getBalances(householdId, period),
    enabled: !data.isLoading && !isSolo,
  });
  const settlementsQuery = useQuery({
    queryKey: queryKeys.settlements(householdId),
    queryFn: () => getSettlements(householdId),
    enabled: !data.isLoading && !isSolo,
  });
  const statsQuery = useQuery({
    queryKey: queryKeys.expenseStats(householdId, month),
    queryFn: () => getExpenseStats(householdId, month),
    enabled: !data.isLoading && isSolo,
  });

  const undoMutation = useMutation({
    mutationFn: (settlementId: string) => deleteSettlement(householdId, settlementId),
    ...mutationToastHandlers({
      successMessage: tToast("settlementUndone"),
      onSuccess: () => {
        invalidateAmounts(queryClient, householdId);
        void queryClient.invalidateQueries({ queryKey: queryKeys.settlements(householdId) });
      },
    }),
  });

  const balances = useMemo(() => balancesQuery.data ?? [], [balancesQuery.data]);
  const nameOf = (tenantId: string) =>
    tenantNameById.get(tenantId) ??
    balances.find((row) => row.tenantId === tenantId)?.tenantName ??
    tCommon("unknown");
  const debts = computeSuggestedSettlements(balances).map((suggestion) =>
    describeSettlement(suggestion, selfTenantId, nameOf),
  );
  const single = debts.length === 1 ? debts[0] : undefined;
  const totalPersonal = balances.reduce((sum, row) => sum + row.personalShare, 0);

  const error = data.error ?? balancesQuery.error ?? settlementsQuery.error ?? statsQuery.error;
  const isLoading =
    data.isLoading ||
    balancesQuery.isLoading ||
    settlementsQuery.isLoading ||
    statsQuery.isLoading;

  const detailsOf = (row: TenantBalance): string[] => {
    const reimbursed = [
      row.settledAmount > 0 &&
        tBalances("reimbursedSent", { amount: formatCurrency(row.settledAmount) }),
      row.settledReceived > 0 &&
        tBalances("reimbursedReceived", { amount: formatCurrency(row.settledReceived) }),
    ].filter(Boolean);
    return [
      tBalances("advancedOwedShort", {
        advanced: formatCurrency(row.paidForOthers),
        due: formatCurrency(row.owedToOthers),
      }),
      ...(reimbursed.length > 0
        ? [`${tBalances("tableReimbursed")} : ${reimbursed.join(" · ")}`]
        : []),
      ...(row.personalShare > 0
        ? [`${tBalances("tablePersonal")} : ${formatCurrency(row.personalShare)}`]
        : []),
    ];
  };

  const settlements = settlementsQuery.data ?? [];

  const periodChoice = !isSolo && household && household.settlementPeriod !== "none" && (
    <Segmented
      label={t("period")}
      value={period}
      onChange={setPeriod}
      options={[
        { value: "current", label: tCommon("thisPeriod") },
        { value: "all", label: tCommon("allTime") },
      ]}
    />
  );

  const actions = canEdit && (
    <div className="flex flex-col gap-1 desk:mt-6 desk:flex-row desk:flex-wrap desk:justify-center desk:gap-3">
      {single && (
        <button
          type="button"
          className={`${mainButton} desk:w-auto`}
          onClick={() => setSheet({ suggestion: single.suggestion })}
        >
          {tCommon("markAsPaid")}
        </button>
      )}
      {activeTenants.length >= 2 && (
        <button
          type="button"
          className="min-h-12 text-[15px] font-semibold text-stone-900 active:opacity-70 desk:rounded-full desk:bg-[#efede7] desk:px-6 desk:hover:bg-[#e8e6df]"
          onClick={() => setSheet({ suggestion: null })}
        >
          {t(debts.length > 0 ? "recordAnotherPayment" : "recordPayment")}
        </button>
      )}
    </div>
  );

  const summary = (
    <section className="flex flex-col items-center pt-4 pb-2 text-center desk:rounded-3xl desk:bg-surface desk:px-6 desk:pt-8 desk:pb-7">
      {single ? (
        <>
          <Avatar name={single.otherName} size="lg" />
          <p className="mt-3 text-base font-semibold text-[#57504b]">
            {t(single.textKey, single.values)}
          </p>
          <p className={bigAmount}>{formatCurrency(single.suggestion.amount)}</p>
        </>
      ) : (
        <>
          <span
            aria-hidden
            className="grid h-16 w-16 place-items-center rounded-full bg-surface text-primary desk:bg-[#efede7]"
          >
            {debts.length === 0 ? (
              <Check className="h-8 w-8" strokeWidth={2.4} />
            ) : (
              <span className="text-2xl font-bold tabular-nums">{debts.length}</span>
            )}
          </span>
          <p className="mt-3 text-[22px] font-bold tracking-[-0.02em] text-stone-900">
            {debts.length === 0
              ? tBalances("summaryAllSettled")
              : tBalances("summaryMultiple", { count: debts.length })}
          </p>
          {debts.length === 0 && (
            <p className={`mt-1 text-[15px] ${mutedText}`}>
              {tBalances("summaryAllSettledHint")}
            </p>
          )}
        </>
      )}
      {isDesktop && actions}
    </section>
  );

  const debtList = debts.length > 1 && (
    <ul className={`${panel} divide-y divide-[#efede7] px-4 py-1 desk:px-5`}>
      {debts.map((debt) => (
        <li key={debt.key} className="py-3.5 xl:flex xl:items-center xl:gap-5">
          <div className="flex items-center gap-3 xl:min-w-0 xl:flex-1">
            <Avatar name={debt.otherName} />
            <span className="min-w-0 flex-1 font-semibold break-words text-stone-900">
              {t(debt.textKey, debt.values)}
            </span>
            <span className={rowAmount}>{formatCurrency(debt.suggestion.amount)}</span>
          </div>
          {canEdit && (
            <div className="mt-2.5 flex justify-end xl:mt-0">
              <button
                type="button"
                className={smallButton}
                onClick={() => setSheet({ suggestion: debt.suggestion })}
              >
                {tCommon("markAsPaid")}
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );

  const details = (
    <section className={panel}>
      <h2 className={`px-4 pt-4 pb-1 desk:px-5 desk:pt-5 ${panelTitle}`}>
        {tBalances("detailsToggle")}
      </h2>
      <ul className="pb-2">
        {balances.map((row) => (
          <li
            key={row.tenantId}
            className="flex min-h-16 items-start gap-3 px-4 py-2.5 text-stone-900 desk:px-5"
          >
            <Avatar name={nameOf(row.tenantId)} />
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline justify-between gap-3">
                <span className="truncate font-semibold">{nameOf(row.tenantId)}</span>
                <span className={`${rowAmount} ${row.balance > 0 ? "text-primary" : ""}`}>
                  {row.balance > 0 && "+"}
                  {formatCurrency(row.balance)}
                </span>
              </p>
              {detailsOf(row).map((line) => (
                <p key={line} className={`text-[13px] ${mutedText}`}>
                  {line}
                </p>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {totalPersonal > 0 && (
        <p className={`border-t border-[#efede7] px-4 py-3 text-[13px] desk:px-5 ${mutedText}`}>
          {tBalances("personalNote", { amount: formatCurrency(totalPersonal) })}
        </p>
      )}
    </section>
  );

  const history = settlements.length > 0 && (
    <section className={panel}>
      {isDesktop ? (
        <h2 className={`px-5 pt-5 pb-1 ${panelTitle}`}>{tBalances("settlementHistory")}</h2>
      ) : (
        <button
          type="button"
          aria-expanded={historyOpen}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left active:bg-stone-100"
          onClick={() => setHistoryOpen((open) => !open)}
        >
          <span className={panelTitle}>{tBalances("settlementHistory")}</span>
          <ChevronDown
            className={`h-5 w-5 transition ${historyOpen ? "rotate-180" : ""}`}
            strokeWidth={2.2}
            aria-hidden
          />
        </button>
      )}
      {(isDesktop || historyOpen) && (
        <ul className="divide-y divide-[#efede7] px-4 pb-1.5 desk:px-5 desk:pb-3">
          {settlements.map((settlement) => {
            const canUndo =
              canEdit &&
              Date.now() - new Date(settlement.createdAt).getTime() < UNDO_WINDOW_MS;
            return (
              <li key={settlement.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline justify-between gap-3 text-stone-900">
                    <span className="truncate font-semibold">
                      {nameOf(settlement.fromTenantId)} → {nameOf(settlement.toTenantId)}
                    </span>
                    <span className={rowAmount}>{formatCurrency(settlement.amount)}</span>
                  </p>
                  <p className={`text-[13px] break-words ${mutedText}`}>
                    {formatShortDate(settlement.date, locale)}
                    {settlement.note &&
                      ` · ${tCommon("settlementNoteQuote", { note: settlement.note })}`}
                  </p>
                </div>
                {canUndo && (
                  <button
                    type="button"
                    className={smallQuietButton}
                    disabled={undoMutation.isPending}
                    onClick={() => undoMutation.mutate(settlement.id)}
                  >
                    {tCommon("undo")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  return (
    <Screen>
      <ScreenHeader
        title={tBalances("title")}
        actions={
          isSolo ? <MonthPicker month={month} onChange={setMonth} /> : isDesktop && periodChoice
        }
      />
      {!isDesktop && periodChoice}

      {error && (
        <ErrorMessage
          message={getApiErrorMessage(error)}
          onRetry={() => {
            data.refetch();
            for (const query of isSolo ? [statsQuery] : [balancesQuery, settlementsQuery]) {
              void query.refetch();
            }
          }}
        />
      )}
      {isLoading && !error && (
        <>
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-44 w-full" />
        </>
      )}

      {isSolo && !isLoading && !error && (
        <ChartCard
          title={t("whereMoneyGoes")}
          isEmpty={(statsQuery.data?.byCategory.length ?? 0) === 0}
          emptyMessage={t("nothingThisMonth")}
        >
          <CategoryBars
            byCategory={statsQuery.data?.byCategory ?? []}
            categories={data.categories}
            categoryLabel={data.categoryLabel}
            onSelect={(categoryId) =>
              navigate(
                `/households/${householdId}/expenses?month=${month}&categoryId=${categoryId}`,
              )
            }
          />
        </ChartCard>
      )}

      {!isSolo && !isLoading && !error && balances.length === 0 && (
        <section className={panel}>
          <EmptyNote
            title={tBalances("noBalanceDataTitle")}
            description={tBalances("noBalanceDataDescription")}
          />
        </section>
      )}

      {!isSolo &&
        !isLoading &&
        !error &&
        balances.length > 0 &&
        (isDesktop ? (
          <Columns
            main={
              <>
                {summary}
                {debtList}
                {details}
              </>
            }
            side={
              <>
                <BalancesChart balances={balances} nameOf={nameOf} withNote={false} />
                {history}
              </>
            }
          />
        ) : (
          <>
            {summary}
            {debtList}
            {actions}
            {details}
            {history}
          </>
        ))}

      {sheet && (
        <SettlementSheet
          householdId={householdId}
          data={data}
          suggestion={sheet.suggestion}
          onClose={() => setSheet(null)}
        />
      )}
    </Screen>
  );
}

export function BalancesPage() {
  const { id = "" } = useParams<{ id: string }>();
  return <Balances key={id} householdId={id} />;
}
