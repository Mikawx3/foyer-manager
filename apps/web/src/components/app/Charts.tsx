import type { Category, CategoryExpenseStat, IncomeStats, TenantBalance } from "@foyer/types";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useFormat } from "../../hooks/useFormat.ts";
import { toCategoryChartSlices } from "../../lib/category-stats.ts";
import { formatMonthLabel, formatMonthShortLabel } from "../../lib/income-stats.ts";
import { CategoryIcon } from "./CategoryIcon.tsx";
import { panel, panelTitle, mutedText } from "./screen-classes.ts";

/** Checked for colour blindness and contrast; each series is also named in the legend. */
const SERIES = { income: "#00897b", expenses: "#c2570c", savings: "#2563eb" } as const;
const AXIS_TICK = { fill: "#6b645f", fontSize: 12 };
const GRID = "#e8e6df";
const MUTED_BAR = "#b9d6d6";
const PRIMARY = "#01696f";

const tooltipStyle = {
  contentStyle: {
    border: "none",
    borderRadius: 16,
    boxShadow: "0 8px 24px rgba(28,25,23,0.16)",
    fontSize: 13,
  },
  itemStyle: { color: "#1c1917" },
  labelStyle: { color: "#6b645f" },
} as const;

export function ChartCard({
  title,
  note,
  isEmpty = false,
  emptyMessage,
  children,
}: {
  title: string;
  note?: string;
  isEmpty?: boolean;
  emptyMessage?: string;
  children: ReactNode;
}) {
  return (
    <section className={`${panel} px-4 py-4 desk:px-5 desk:py-5`}>
      <h2 className={panelTitle}>{title}</h2>
      {note && <p className={`mt-1 text-[13px] ${mutedText}`}>{note}</p>}
      <div className="mt-3 min-w-0">
        {isEmpty ? (
          <p className={`py-6 text-center text-[15px] ${mutedText}`}>{emptyMessage}</p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5 text-[13px] text-stone-900">
          <span
            aria-hidden
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: item.color }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function useCompactCurrency() {
  const { locale } = useFormat();
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    notation: "compact",
    maximumFractionDigits: 1,
  });
  return (value: number) => formatter.format(value);
}

function useCurrencyTooltip() {
  const { formatCurrency } = useFormat();
  return (value: unknown) => formatCurrency(Number(value) || 0);
}

/** Categories from the most to the least expensive. Tapping one shows its expenses. */
export function CategoryBars({
  byCategory,
  categories,
  categoryLabel,
  selectedId,
  onSelect,
}: {
  byCategory: CategoryExpenseStat[];
  categories: Category[];
  categoryLabel: (category: Category) => string;
  selectedId?: string;
  onSelect: (categoryId: string) => void;
}) {
  const { t: tCommon } = useTranslation("common");
  const { formatCurrency, formatPercent } = useFormat();
  const rows = toCategoryChartSlices(byCategory, categories, categoryLabel, tCommon("unknown"));
  const highest = Math.max(...rows.map((row) => row.value), 0);

  return (
    <ul>
      {rows.map((row) => {
        const selected = row.categoryId === selectedId;
        return (
          <li key={row.categoryId}>
            <button
              type="button"
              aria-pressed={selectedId === undefined ? undefined : selected}
              onClick={() => onSelect(row.categoryId)}
              className={`flex min-h-[60px] w-full items-center gap-3 rounded-2xl py-1.5 text-left transition active:bg-stone-100 desk:-mx-2 desk:w-[calc(100%+1rem)] desk:px-2 desk:hover:bg-[#f9f8f5] ${
                selected ? "bg-[#efede7] px-2" : ""
              }`}
            >
              <CategoryIcon category={categories.find((item) => item.id === row.categoryId)} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-semibold text-stone-900">{row.name}</span>
                  <span className="shrink-0 font-bold tabular-nums text-stone-900">
                    {formatCurrency(row.value)}
                  </span>
                </span>
                <span className="mt-1.5 flex items-center gap-3">
                  <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#efede7]">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{
                        width: `${highest > 0 ? Math.max(2, (row.value / highest) * 100) : 0}%`,
                      }}
                    />
                  </span>
                  <span className={`w-9 shrink-0 text-right text-[13px] tabular-nums ${mutedText}`}>
                    {formatPercent(Math.round(row.sharePercent))}
                  </span>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Spending of the last six months, the chosen one in full colour. */
export function SpendingTrend({
  trend,
  month,
}: {
  trend: { month: string; total: number }[];
  month: string;
}) {
  const { t } = useTranslation("dashboard");
  const { t: tApp } = useTranslation("app");
  const { locale } = useFormat();
  const compact = useCompactCurrency();
  const tooltip = useCurrencyTooltip();

  return (
    <ChartCard
      title={t("monthlyTrend")}
      isEmpty={trend.every((point) => point.total === 0)}
      emptyMessage={t("monthlyTrendEmpty")}
    >
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={trend} margin={{ top: 22, right: 0, left: 0, bottom: 0 }}>
          <XAxis
            dataKey="month"
            tick={AXIS_TICK}
            tickFormatter={(value: string) => formatMonthShortLabel(value, locale)}
            axisLine={false}
            tickLine={false}
            interval={0}
          />
          <Tooltip
            {...tooltipStyle}
            cursor={{ fill: "#f5f4f0" }}
            formatter={(value) => [tooltip(value), tApp("expenses")]}
            labelFormatter={(value) => formatMonthLabel(String(value), locale)}
          />
          <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
            {trend.map((point) => (
              <Cell key={point.month} fill={point.month === month ? PRIMARY : MUTED_BAR} />
            ))}
            <LabelList
              dataKey="total"
              position="top"
              formatter={(value) => compact(Number(value) || 0)}
              fill="#1c1917"
              fontSize={11}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** Income, spending and what is left, month after month. */
export function IncomeTrend({ trend }: { trend: IncomeStats["trend"] }) {
  const { t } = useTranslation("income");
  const { locale } = useFormat();
  const compact = useCompactCurrency();
  const tooltip = useCurrencyTooltip();
  const lines = [
    { key: "income", color: SERIES.income, label: t("income") },
    { key: "expenses", color: SERIES.expenses, label: t("expenses") },
    { key: "savings", color: SERIES.savings, label: t("savings") },
  ];

  return (
    <ChartCard
      title={t("stats.trend")}
      isEmpty={trend.every(
        (point) => point.income === 0 && point.expenses === 0 && point.savings === 0,
      )}
      emptyMessage={t("noIncome")}
    >
      <Legend items={lines} />
      <ResponsiveContainer width="100%" height={210}>
        <LineChart data={trend} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis
            dataKey="month"
            tick={AXIS_TICK}
            tickFormatter={(value: string) => formatMonthShortLabel(value, locale)}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={AXIS_TICK}
            tickFormatter={compact}
            axisLine={false}
            tickLine={false}
            width={52}
          />
          <Tooltip
            {...tooltipStyle}
            formatter={(value) => tooltip(value)}
            labelFormatter={(value) => formatMonthLabel(String(value), locale)}
          />
          {lines.map((line) => (
            <Line
              key={line.key}
              type="linear"
              dataKey={line.key}
              name={line.label}
              stroke={line.color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 5, stroke: "#ffffff", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** For each member: what came in, what they spent, what is left. */
export function MembersBudget({
  rows,
  focusTenantId,
}: {
  rows: IncomeStats["byTenant"];
  focusTenantId?: string;
}) {
  const { t } = useTranslation("income");
  const { formatCurrency, formatPercent } = useFormat();
  const highest = Math.max(...rows.flatMap((row) => [row.income, row.expenses]), 0);
  const width = (value: number) =>
    value > 0 && highest > 0 ? `${Math.max(2, (value / highest) * 100)}%` : "0%";

  return (
    <ChartCard
      title={t("stats.budgetVsExpenses")}
      isEmpty={highest === 0}
      emptyMessage={t("noIncome")}
    >
      <Legend
        items={[
          { color: SERIES.income, label: t("income") },
          { color: SERIES.expenses, label: t("expenses") },
        ]}
      />
      <ul className="divide-y divide-[#efede7]">
        {rows.map((row) => (
          <li key={row.tenantId} className="py-3 last:pb-0">
            <p
              className={`text-stone-900 ${
                focusTenantId === undefined || focusTenantId === row.tenantId
                  ? "font-bold"
                  : "font-medium"
              }`}
            >
              {row.tenantName}
            </p>
            {(["income", "expenses"] as const).map((key) => (
              <div key={key} className="mt-1.5 flex items-center gap-3">
                <span aria-hidden className="h-2.5 flex-1">
                  <span
                    className="block h-full rounded-r"
                    style={{ width: width(row[key]), backgroundColor: SERIES[key] }}
                  />
                </span>
                <span className="w-24 shrink-0 text-right text-sm font-semibold tabular-nums text-stone-900">
                  <span className="sr-only">{t(key)} </span>
                  {formatCurrency(row[key])}
                </span>
              </div>
            ))}
            <p className={`mt-1.5 text-[13px] ${mutedText}`}>
              {t("columns.balance")} {formatCurrency(row.balance)}
              {row.income > 0 &&
                ` · ${t("columns.savingsRate")} ${formatPercent(row.savingsRate)}`}
            </p>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

/** Who is ahead (to the right) and who is behind (to the left) since the beginning. */
export function BalancesChart({
  balances,
  nameOf,
  withNote = true,
}: {
  balances: TenantBalance[];
  nameOf: (tenantId: string) => string | undefined;
  /** Next to figures of one month: says that these ones count everything since the start. */
  withNote?: boolean;
}) {
  const { t } = useTranslation("dashboard");
  const { formatSignedCurrency } = useFormat();
  const highest = Math.max(...balances.map((row) => Math.abs(row.balance)), 0);

  return (
    <ChartCard
      title={t("balancesChart")}
      note={withNote ? t("balancesCumulativeNote") : undefined}
      isEmpty={balances.length === 0}
      emptyMessage={t("balancesChartEmpty")}
    >
      <ul className="space-y-3">
        {balances.map((row) => {
          const width = highest > 0 ? `${(Math.abs(row.balance) / highest) * 100}%` : "0%";
          const ahead = row.balance >= 0;
          return (
            <li key={row.tenantId}>
              <p className="flex justify-between gap-3 text-[15px]">
                <span className="truncate font-semibold text-stone-900">
                  {nameOf(row.tenantId) ?? row.tenantName}
                </span>
                <span className="font-bold tabular-nums text-stone-900">
                  {formatSignedCurrency(row.balance)}
                </span>
              </p>
              <div aria-hidden className="mt-1.5 grid h-2.5 grid-cols-2">
                <span className="flex justify-end border-r border-stone-400">
                  {!ahead && (
                    <span
                      className="h-full rounded-l"
                      style={{ width, backgroundColor: SERIES.expenses }}
                    />
                  )}
                </span>
                <span>
                  {ahead && row.balance > 0 && (
                    <span
                      className="block h-full rounded-r"
                      style={{ width, backgroundColor: SERIES.income }}
                    />
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </ChartCard>
  );
}
