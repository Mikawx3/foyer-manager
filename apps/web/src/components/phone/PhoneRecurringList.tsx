import type { Category, RecurringExpense } from "@foyer/types";
import { Pause, Pencil, Play, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../hooks/useFormat.ts";
import { getCategoryDisplayName } from "../../lib/category-label.ts";
import { formatShortDate } from "../../lib/format.ts";
import { Modal } from "../ui/Modal.tsx";
import { CategoryIcon } from "./CategoryIcon.tsx";
import { PhoneDetailLine } from "./PhoneUi.tsx";
import { phoneAmount, phoneCard, phoneMuted, phoneQuiet, phoneRow } from "./phone-classes.ts";

interface PhoneRecurringListProps {
  items: RecurringExpense[];
  categoryById: Map<string, Category>;
  dueStatus: (nextDueDate: string) => "due" | "overdue" | null;
  canEdit: boolean;
  isToggling: boolean;
  onEdit: (item: RecurringExpense) => void;
  onToggle: (item: RecurringExpense) => void;
  onDelete: (item: RecurringExpense) => void;
}

/** Recurring expenses as short lines; the details and the actions open on tap. */
export function PhoneRecurringList({
  items,
  categoryById,
  dueStatus,
  canEdit,
  isToggling,
  onEdit,
  onToggle,
  onDelete,
}: PhoneRecurringListProps) {
  const { t } = useTranslation("recurring");
  const { t: tCommon } = useTranslation("common");
  const { t: tCategories } = useTranslation("categories");
  const { locale, formatCurrency, formatDate } = useFormat();
  const [openedId, setOpenedId] = useState<string | null>(null);
  const opened = items.find((item) => item.id === openedId);

  const statusText = (item: RecurringExpense): string | null => {
    if (!item.active) {
      return tCommon("paused");
    }
    const status = dueStatus(item.nextDueDate);
    return status === null ? null : tCommon(status === "due" ? "dueToday" : "overdue");
  };
  const act = (action: (item: RecurringExpense) => void) => {
    if (opened) {
      action(opened);
    }
    setOpenedId(null);
  };
  const openedCategory = opened?.category ? categoryById.get(opened.category) : undefined;

  return (
    <>
      <ul className={`${phoneCard} py-1.5`}>
        {items.map((item) => {
          const status = statusText(item);
          return (
            <li key={item.id}>
              <button
                type="button"
                className={`${phoneRow} min-h-[58px]`}
                onClick={() => setOpenedId(item.id)}
              >
                <CategoryIcon category={item.category ? categoryById.get(item.category) : undefined} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{item.title}</span>
                  <span className={`block truncate text-[13px] ${phoneMuted}`}>
                    {status && <span className="font-semibold text-[#8a4a05]">{status} · </span>}
                    {tCommon(item.frequency)} · {formatShortDate(item.nextDueDate, locale)}
                  </span>
                </span>
                <span className={phoneAmount}>{formatCurrency(item.amount)}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {opened && (
        <Modal title={t("isRecurring")} open onClose={() => setOpenedId(null)}>
          <div className="space-y-4">
            <div className="flex flex-col items-center text-center">
              <CategoryIcon category={openedCategory} size="lg" />
              <p className="mt-3 max-w-full text-base font-semibold break-words text-stone-900">
                {opened.title}
              </p>
              <p className="text-[40px] leading-tight font-bold tracking-[-0.03em] tabular-nums text-stone-900">
                {formatCurrency(opened.amount)}
              </p>
            </div>
            <dl className="rounded-3xl bg-[#f5f4f0] px-4 py-2">
              <PhoneDetailLine label={t("tableFrequency")}>
                {tCommon(opened.frequency)}
              </PhoneDetailLine>
              <PhoneDetailLine label={t("tableNextDue")}>
                {formatDate(opened.nextDueDate)}
              </PhoneDetailLine>
              <PhoneDetailLine label={t("tableStatus")}>
                {statusText(opened) ?? tCommon("active")}
              </PhoneDetailLine>
              <PhoneDetailLine label={t("tableCategory")}>
                {openedCategory
                  ? getCategoryDisplayName(openedCategory, tCategories)
                  : tCommon("dash")}
              </PhoneDetailLine>
              <PhoneDetailLine label={t("tablePaidBy")}>{opened.paidBy.name}</PhoneDetailLine>
            </dl>
            {canEdit && (
              <div className="space-y-2.5">
                <button type="button" className={phoneQuiet} onClick={() => act(onEdit)}>
                  <Pencil className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
                  {tCommon("edit")}
                </button>
                <button
                  type="button"
                  className={phoneQuiet}
                  disabled={isToggling}
                  onClick={() => act(onToggle)}
                >
                  {opened.active ? (
                    <Pause className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
                  ) : (
                    <Play className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
                  )}
                  {opened.active ? tCommon("pause") : tCommon("resume")}
                </button>
                <button
                  type="button"
                  className={`${phoneQuiet} text-[#b01c3a]`}
                  onClick={() => act(onDelete)}
                >
                  <Trash2 className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
                  {tCommon("delete")}
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
