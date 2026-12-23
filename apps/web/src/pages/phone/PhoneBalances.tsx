import type { TenantBalance } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { PhoneCategoryBars, PhoneChartCard } from "../../components/phone/PhoneCharts.tsx";
import { PhoneMonthPicker } from "../../components/phone/PhoneMonthPicker.tsx";
import {
  PhoneAvatar,
  PhoneEmpty,
  PhoneHeader,
  PhoneScreen,
  PhoneSegmented,
} from "../../components/phone/PhoneUi.tsx";
import { SettlementSheet } from "../../components/phone/SettlementSheet.tsx";
import {
  phoneAmount,
  phoneBigAmount,
  phoneCard,
  phoneCardTitle,
  phoneMuted,
  phonePrimary,
  phoneRow,
} from "../../components/phone/phone-classes.ts";
import { ErrorMessage } from "../../components/ui/ErrorMessage.tsx";
import { Skeleton } from "../../components/ui/Skeleton.tsx";
import { useFormat } from "../../hooks/useFormat.ts";
import { useHouseholdData } from "../../hooks/useHouseholdData.ts";
import {
  deleteSettlement,
  getApiErrorMessage,
  getBalances,
  getExpenseStats,
  getSettlements,
} from "../../lib/api.ts";
import { currentMonthValue } from "../../lib/expense-list-filters.ts";
import { formatShortDate } from "../../lib/format.ts";
import { invalidateAmounts } from "../../lib/invalidate-household.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import { describeSettlement } from "../../lib/settlement-view.ts";
import {
  computeSuggestedSettlements,
  type SuggestedSettlement,
} from "../../lib/suggested-settlements.ts";
import { mutationToastHandlers } from "../../lib/toast.ts";

const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000;

type OpenSheet = { suggestion: SuggestedSettlement | null } | null;

export function PhoneBalances({ householdId }: { householdId: string }) {
  const { t } = useTranslation("phone");
  const { t: tBalances } = useTranslation("balances");
  const { t: tCommon } = useTranslation("common");
  const { t: tToast } = useTranslation("toast");
  const { locale, formatCurrency } = useFormat();
  const navigate = useNavigate();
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

  return (
    <PhoneScreen>
      <PhoneHeader
        title={tBalances("title")}
        actions={isSolo && <PhoneMonthPicker month={month} onChange={setMonth} />}
      />

      {!isSolo && household && household.settlementPeriod !== "none" && (
        <PhoneSegmented
          label={t("period")}
          value={period}
          onChange={setPeriod}
          options={[
            { value: "current", label: tCommon("thisPeriod") },
            { value: "all", label: tCommon("allTime") },
          ]}
        />
      )}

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
        <PhoneChartCard
          title={t("whereMoneyGoes")}
          isEmpty={(statsQuery.data?.byCategory.length ?? 0) === 0}
          emptyMessage={t("nothingThisMonth")}
        >
          <PhoneCategoryBars
            byCategory={statsQuery.data?.byCategory ?? []}
            categories={data.categories}
            categoryLabel={data.categoryLabel}
            onSelect={(categoryId) =>
              navigate(
                `/households/${householdId}/expenses?month=${month}&categoryId=${categoryId}`,
              )
            }
          />
        </PhoneChartCard>
      )}

      {!isSolo && !isLoading && !error && balances.length === 0 && (
        <section className={phoneCard}>
          <PhoneEmpty
            title={tBalances("noBalanceDataTitle")}
            description={tBalances("noBalanceDataDescription")}
          />
        </section>
      )}

      {!isSolo && !isLoading && !error && balances.length > 0 && (
        <>
          <section className="flex flex-col items-center pt-4 pb-2 text-center">
            {single ? (
              <>
                <PhoneAvatar name={single.otherName} size="lg" />
                <p className="mt-3 text-base font-semibold text-[#57504b]">
                  {t(single.textKey, single.values)}
                </p>
                <p className={phoneBigAmount}>{formatCurrency(single.suggestion.amount)}</p>
              </>
            ) : (
              <>
                <span
                  aria-hidden
                  className="grid h-16 w-16 place-items-center rounded-full bg-surface text-primary"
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
                  <p className={`mt-1 text-[15px] ${phoneMuted}`}>
                    {tBalances("summaryAllSettledHint")}
                  </p>
                )}
              </>
            )}
          </section>

          {debts.length > 1 && (
            <ul className={`${phoneCard} divide-y divide-[#efede7] px-4 py-1`}>
              {debts.map((debt) => (
                <li key={debt.key} className="py-3.5">
                  <div className="flex items-center gap-3">
                    <PhoneAvatar name={debt.otherName} />
                    <span className="min-w-0 flex-1 font-semibold break-words text-stone-900">
                      {t(debt.textKey, debt.values)}
                    </span>
                    <span className={phoneAmount}>{formatCurrency(debt.suggestion.amount)}</span>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      className="mt-2.5 ml-auto flex min-h-11 items-center rounded-[22px] bg-primary px-4 text-sm font-semibold text-white active:scale-[0.97]"
                      onClick={() => setSheet({ suggestion: debt.suggestion })}
                    >
                      {tCommon("markAsPaid")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {canEdit && (
            <div className="flex flex-col gap-1">
              {single && (
                <button
                  type="button"
                  className={phonePrimary}
                  onClick={() => setSheet({ suggestion: single.suggestion })}
                >
                  {tCommon("markAsPaid")}
                </button>
              )}
              {activeTenants.length >= 2 && (
                <button
                  type="button"
                  className="min-h-12 text-[15px] font-semibold text-stone-900 active:opacity-70"
                  onClick={() => setSheet({ suggestion: null })}
                >
                  {t(debts.length > 0 ? "recordAnotherPayment" : "recordPayment")}
                </button>
              )}
            </div>
          )}

          <section className={phoneCard}>
            <h2 className={`px-4 pt-4 pb-1 ${phoneCardTitle}`}>{tBalances("detailsToggle")}</h2>
            <ul className="pb-2">
              {balances.map((row) => (
                <li key={row.tenantId} className={`${phoneRow} min-h-16 items-start py-2.5`}>
                  <PhoneAvatar name={nameOf(row.tenantId)} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline justify-between gap-3">
                      <span className="truncate font-semibold">{nameOf(row.tenantId)}</span>
                      <span className={`${phoneAmount} ${row.balance > 0 ? "text-primary" : ""}`}>
                        {row.balance > 0 && "+"}
                        {formatCurrency(row.balance)}
                      </span>
                    </p>
                    {detailsOf(row).map((line) => (
                      <p key={line} className={`text-[13px] ${phoneMuted}`}>
                        {line}
                      </p>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            {totalPersonal > 0 && (
              <p className={`border-t border-[#efede7] px-4 py-3 text-[13px] ${phoneMuted}`}>
                {tBalances("personalNote", { amount: formatCurrency(totalPersonal) })}
              </p>
            )}
          </section>

          {settlements.length > 0 && (
            <section className={phoneCard}>
              <button
                type="button"
                aria-expanded={historyOpen}
                className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left active:bg-stone-100"
                onClick={() => setHistoryOpen((open) => !open)}
              >
                <span className={phoneCardTitle}>{tBalances("settlementHistory")}</span>
                <ChevronDown
                  className={`h-5 w-5 transition ${historyOpen ? "rotate-180" : ""}`}
                  strokeWidth={2.2}
                  aria-hidden
                />
              </button>
              {historyOpen && (
                <ul className="divide-y divide-[#efede7] px-4 pb-1.5">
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
                            <span className={phoneAmount}>{formatCurrency(settlement.amount)}</span>
                          </p>
                          <p className={`text-[13px] break-words ${phoneMuted}`}>
                            {formatShortDate(settlement.date, locale)}
                            {settlement.note &&
                              ` · ${tCommon("settlementNoteQuote", { note: settlement.note })}`}
                          </p>
                        </div>
                        {canUndo && (
                          <button
                            type="button"
                            className="min-h-11 shrink-0 rounded-full bg-[#efede7] px-4 text-sm font-semibold text-stone-900 active:scale-[0.97] disabled:opacity-50"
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
          )}
        </>
      )}

      {sheet && (
        <SettlementSheet
          householdId={householdId}
          data={data}
          suggestion={sheet.suggestion}
          onClose={() => setSheet(null)}
        />
      )}
    </PhoneScreen>
  );
}
