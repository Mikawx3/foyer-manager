import type { Expense } from "@foyer/types";
import { Repeat } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../hooks/useFormat.ts";
import type { HouseholdData } from "../../hooks/useHouseholdData.ts";
import { formatShortDate } from "../../lib/format.ts";
import { CategoryIcon } from "./CategoryIcon.tsx";
import { phoneAmount, phoneMuted, phoneRow } from "./phone-classes.ts";

/** One line of a list of expenses. Everything else about it opens on tap. */
export function ExpenseRow({
  expense,
  data,
  onOpen,
}: {
  expense: Expense;
  data: HouseholdData;
  onOpen: (expense: Expense) => void;
}) {
  const { t } = useTranslation("recurring");
  const { locale, formatCurrency } = useFormat();
  const payer = data.isSolo ? undefined : data.tenantNameById.get(expense.paidByTenantId);

  return (
    <li>
      <button type="button" className={`${phoneRow} min-h-[58px]`} onClick={() => onOpen(expense)}>
        <CategoryIcon category={data.categoryById.get(expense.categoryId)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{expense.description}</span>
          <span className={`flex items-center gap-1.5 text-[13px] ${phoneMuted}`}>
            <span className="truncate">
              {formatShortDate(expense.date, locale)}
              {payer && ` · ${payer}`}
            </span>
            {expense.recurringExpenseId && (
              <Repeat
                className="h-3.5 w-3.5 shrink-0"
                strokeWidth={2.2}
                role="img"
                aria-label={t("isRecurring")}
              />
            )}
          </span>
        </span>
        <span className={phoneAmount}>{formatCurrency(expense.amount)}</span>
      </button>
    </li>
  );
}
