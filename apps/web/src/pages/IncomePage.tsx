import type { IncomeTemplate, ResolvedIncome } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { IncomeFormModal, type IncomeFormMode } from "../components/income/IncomeFormModal.tsx";
import { TenantIncomeListModal } from "../components/income/TenantIncomeListModal.tsx";
import {
  BalancesChart,
  CategoryBars,
  ChartCard,
  IncomeTrend,
  MembersBudget,
  SpendingTrend,
} from "../components/app/Charts.tsx";
import { MonthPicker } from "../components/app/MonthPicker.tsx";
import {
  Avatar,
  Columns,
  RowChevron,
  ScreenHeader,
  Screen,
  Segmented,
} from "../components/app/ScreenUi.tsx";
import {
  rowAmount,
  panel,
  panelTitle,
  textLink,
  mutedText,
  listRow,
} from "../components/app/screen-classes.ts";
import { ConfirmModal } from "../components/ui/ConfirmModal.tsx";
import { ErrorMessage } from "../components/ui/ErrorMessage.tsx";
import { Skeleton } from "../components/ui/Skeleton.tsx";
import { useFormat } from "../hooks/useFormat.ts";
import { useHouseholdData } from "../hooks/useHouseholdData.ts";
import { useIsDesktop } from "../hooks/useIsDesktop.ts";
import {
  deleteIncome,
  deleteIncomeTemplate,
  getApiErrorMessage,
  getBalances,
  getIncomeStats,
  listIncomes,
  listIncomeTemplates,
} from "../lib/api.ts";
import { currentMonthValue, type ParticipantScope } from "../lib/expense-list-filters.ts";
import { aggregateIncomeByTenant } from "../lib/income-stats.ts";
import { queryKeys } from "../lib/query-keys.ts";
import { mutationToastHandlers } from "../lib/toast.ts";
import { iconBtn } from "../lib/ui-classes.ts";

interface FormState {
  mode: IncomeFormMode;
  tenantId?: string;
  resolved?: ResolvedIncome;
  template?: IncomeTemplate;
}

function Budget({ householdId }: { householdId: string }) {
  const { t } = useTranslation("income");
  const { t: tApp } = useTranslation("app");
  const { t: tCommon } = useTranslation("common");
  const { t: tExpenses } = useTranslation("expenses");
  const { t: tToast } = useTranslation("toast");
  const { formatCurrency, formatPercent } = useFormat();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const queryClient = useQueryClient();
  const data = useHouseholdData(householdId);
  const { isSolo, activeTenants, tenantNameById } = data;

  const [month, setMonth] = useState(currentMonthValue);
  const [chosenScope, setChosenScope] = useState<ParticipantScope>("all");
  const [chosenTenantId, setChosenTenantId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [listTenantId, setListTenantId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<IncomeTemplate | null>(null);

  const scope: ParticipantScope = isSolo ? "all" : chosenScope;
  // Opens on the person holding the phone, who can then look at someone else.
  const focusTenantId =
    scope === "personal" && activeTenants.length > 1
      ? (
          activeTenants.find((tenant) => tenant.id === chosenTenantId) ??
          activeTenants.find((tenant) => tenant.id === data.selfTenantId) ??
          activeTenants[0]
        )?.id
      : undefined;

  const statsQuery = useQuery({
    queryKey: queryKeys.incomeStats(householdId, month, scope, focusTenantId),
    queryFn: () => getIncomeStats(householdId, month, scope, focusTenantId),
    enabled: !data.isLoading,
  });
  const templatesQuery = useQuery({
    queryKey: queryKeys.incomeTemplates(householdId),
    queryFn: () => listIncomeTemplates(householdId),
  });
  const incomesQuery = useQuery({
    queryKey: queryKeys.incomes(householdId, month),
    queryFn: () => listIncomes(householdId, month),
  });
  const balancesQuery = useQuery({
    queryKey: queryKeys.balances(householdId),
    queryFn: () => getBalances(householdId),
  });

  const queries = [statsQuery, templatesQuery, incomesQuery, balancesQuery];
  const error = data.error ?? queries.find((query) => query.error)?.error;
  const isLoading = data.isLoading || queries.some((query) => query.isLoading);
  const refetchAll = () => {
    data.refetch();
    for (const query of queries) {
      void query.refetch();
    }
  };

  const refreshIncomes = () => {
    for (const scopeKey of ["income-templates", "incomes", "income-stats"]) {
      void queryClient.invalidateQueries({ queryKey: [scopeKey, householdId] });
    }
  };
  const resetOverrideMutation = useMutation({
    mutationFn: (overrideId: string) => deleteIncome(householdId, overrideId),
    ...mutationToastHandlers({
      successMessage: tToast("incomeOverrideReset"),
      onSuccess: refreshIncomes,
    }),
  });
  const deleteTemplateMutation = useMutation({
    mutationFn: (templateId: string) => deleteIncomeTemplate(householdId, templateId),
    ...mutationToastHandlers({
      successMessage: tToast("incomeTemplateDeleted"),
      onSuccess: () => {
        refreshIncomes();
        setDeleting(null);
      },
    }),
  });

  const incomes = incomesQuery.data ?? [];
  const incomeByTenant = useMemo(
    () => aggregateIncomeByTenant(incomesQuery.data ?? []),
    [incomesQuery.data],
  );
  const templates = templatesQuery.data ?? [];
  const activeTemplates = templates.filter((template) => template.active);
  const stats = statsQuery.data;

  const openForm = (next: FormState) => {
    setListTenantId(null);
    setForm(next);
  };

  const scopeChoice = !isSolo && (
    <Segmented
      label={tExpenses("participantScopeLabel")}
      value={scope}
      onChange={setChosenScope}
      options={(["all", "shared", "personal"] as const).map((value) => ({
        value,
        label: tExpenses(`participantScope.${value}`),
      }))}
    />
  );

  const personChoice = focusTenantId && (
    <Segmented
      label={t("focusTenantLabel")}
      value={focusTenantId}
      onChange={setChosenTenantId}
      options={activeTenants.map((tenant) => ({
        value: tenant.id,
        label: tenantNameById.get(tenant.id) ?? tenant.name,
      }))}
    />
  );

  const summary = stats && (
    <section className={`${panel} px-4 py-4 desk:px-7 desk:py-6`}>
      <h2 className={`text-sm ${mutedText}`}>{t("stats.remaining")}</h2>
      <p className="text-[34px] leading-tight font-bold tracking-[-0.03em] tabular-nums text-stone-900 desk:text-[3rem]">
        {formatCurrency(stats.remainingBudget)}
      </p>
      <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-[#efede7] pt-3">
        {[
          { label: t("income"), value: formatCurrency(stats.totalIncome) },
          { label: t("expenses"), value: formatCurrency(stats.totalExpenses) },
          {
            label: t("stats.savingsRate"),
            value:
              stats.totalIncome > 0
                ? formatPercent(stats.savingsRate)
                : tCommon("dash"),
          },
        ].map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className={`truncate text-[13px] ${mutedText}`}>{item.label}</dt>
            <dd className="text-[15px] font-bold tabular-nums text-stone-900">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
      {stats.largestExpense && (
        <p className="mt-3 flex items-baseline justify-between gap-3 border-t border-[#efede7] pt-3 text-[15px]">
          <span className="min-w-0">
            <span className={`block text-[13px] ${mutedText}`}>
              {t("stats.largestExpense")}
            </span>
            <span className="block truncate font-semibold text-stone-900">
              {stats.largestExpense.description}
            </span>
          </span>
          <span className={rowAmount}>{formatCurrency(stats.largestExpense.amount)}</span>
        </p>
      )}
    </section>
  );

  const categories = stats && (
    <ChartCard
      title={tApp("whereMoneyGoes")}
      isEmpty={stats.byCategory.length === 0}
      emptyMessage={tApp("nothingThisMonth")}
    >
      <CategoryBars
        byCategory={stats.byCategory}
        categories={data.categories}
        categoryLabel={data.categoryLabel}
        onSelect={(categoryId) =>
          navigate(
            `/households/${householdId}/expenses?month=${month}&categoryId=${categoryId}&view=${scope}`,
          )
        }
      />
    </ChartCard>
  );

  const incomesOfMonth = (
    <section className={panel}>
      <div className="flex items-center justify-between gap-3 px-4 pt-2 desk:px-5 desk:pt-3">
        <h2 className={panelTitle}>{t("income")}</h2>
        <button
          type="button"
          className={textLink}
          aria-label={t("addIncome")}
          onClick={() => openForm({ mode: "create-month" })}
        >
          {tApp("add")}
        </button>
      </div>
      <ul className="pb-1.5">
        {activeTenants.map((tenant) => {
          const name = tenantNameById.get(tenant.id) ?? tenant.name;
          return (
            <li key={tenant.id}>
              <button
                type="button"
                className={`${listRow} min-h-[60px]`}
                onClick={() => setListTenantId(tenant.id)}
              >
                <Avatar name={name} />
                <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
                <span className={rowAmount}>
                  {formatCurrency(incomeByTenant.get(tenant.id) ?? 0)}
                </span>
                <RowChevron />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );

  const incomesOfEveryMonth = (
    <section className={panel}>
      <div className="flex items-center justify-between gap-3 px-4 pt-2 desk:px-5 desk:pt-3">
        <h2 className={panelTitle}>{tApp("everyMonthIncome")}</h2>
        <button
          type="button"
          className={textLink}
          aria-label={`${tApp("add")} : ${t("recurringTitle")}`}
          onClick={() => openForm({ mode: "create-recurring" })}
        >
          {tApp("add")}
        </button>
      </div>
      <p className={`px-4 pb-2 text-[13px] desk:px-5 ${mutedText}`}>{t("recurringSubtitle")}</p>
      <ul className="pb-1.5">
        {activeTemplates.map((template) => (
          <li key={template.id} className="flex items-center gap-1 pr-2">
            <button
              type="button"
              className={`${listRow} min-h-[60px] min-w-0 flex-1 pr-1`}
              aria-label={`${t("editRecurring")} : ${template.label}`}
              onClick={() => openForm({ mode: "edit-template", template })}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{template.label}</span>
                <span className={`block truncate text-[13px] ${mutedText}`}>
                  {[tenantNameById.get(template.tenantId), template.note]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className={rowAmount}>{formatCurrency(template.amount)}</span>
            </button>
            <button
              type="button"
              className={iconBtn}
              onClick={() => setDeleting(template)}
              aria-label={`${t("deleteIncome")} : ${template.label}`}
            >
              <Trash2 className="h-[18px] w-[18px]" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  const incomeTrend = stats && <IncomeTrend trend={stats.trend} />;
  const spendingTrend = stats && (
    <SpendingTrend
      trend={stats.trend.map((point) => ({ month: point.month, total: point.expenses }))}
      month={month}
    />
  );
  const membersBudget = stats && (
    <MembersBudget rows={stats.byTenant} focusTenantId={focusTenantId} />
  );
  const balancesChart = !isSolo && (
    <BalancesChart
      balances={balancesQuery.data ?? []}
      nameOf={(id) => tenantNameById.get(id)}
    />
  );

  return (
    <Screen>
      <ScreenHeader
        title={tApp("budget")}
        actions={<MonthPicker month={month} onChange={setMonth} />}
      />

      {isDesktop ? (
        !isSolo && (
          <div className="flex flex-wrap items-center gap-3">
            {scopeChoice}
            {personChoice}
          </div>
        )
      ) : (
        <>
          {scopeChoice}
          {personChoice}
        </>
      )}

      {error && <ErrorMessage message={getApiErrorMessage(error)} onRetry={refetchAll} />}

      {isLoading && !error && (
        <>
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-72 w-full" />
        </>
      )}

      {!isLoading &&
        !error &&
        (isDesktop ? (
          <Columns
            main={
              <>
                {summary}
                {incomeTrend}
                {spendingTrend}
                {membersBudget}
              </>
            }
            side={
              <>
                {incomesOfMonth}
                {incomesOfEveryMonth}
                {categories}
                {balancesChart}
              </>
            }
          />
        ) : (
          <>
            {summary}
            {categories}
            {incomesOfMonth}
            {incomesOfEveryMonth}
            {incomeTrend}
            {spendingTrend}
            {membersBudget}
            {balancesChart}
          </>
        ))}

      <TenantIncomeListModal
        open={listTenantId !== null}
        onClose={() => setListTenantId(null)}
        tenant={activeTenants.find((tenant) => tenant.id === listTenantId) ?? null}
        incomes={incomes}
        onEdit={(resolved) => openForm({ mode: "edit-resolved", resolved })}
        onAdd={() => openForm({ mode: "create-month", tenantId: listTenantId ?? undefined })}
        onResetOverride={(income) => {
          if (income.overrideId) {
            resetOverrideMutation.mutate(income.overrideId);
          }
        }}
      />
      <IncomeFormModal
        open={form !== null}
        onClose={() => setForm(null)}
        householdId={householdId}
        month={month}
        tenants={activeTenants}
        formMode={form?.mode ?? "create-month"}
        editingResolved={form?.resolved ?? null}
        editingTemplate={form?.template ?? null}
        initialTenantId={form?.tenantId}
        existingIncomes={incomes}
        templates={templates}
      />
      <ConfirmModal
        isOpen={deleting !== null}
        title={t("deleteIncome")}
        message={t("deleteConfirm")}
        variant="danger"
        confirmLabel={tCommon("delete")}
        cancelLabel={tCommon("cancel")}
        onConfirm={() => deleting && deleteTemplateMutation.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
        isLoading={deleteTemplateMutation.isPending}
      />
    </Screen>
  );
}

export function IncomePage() {
  const { id = "" } = useParams<{ id: string }>();
  return <Budget key={id} householdId={id} />;
}
