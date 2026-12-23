import type { Expense } from "@foyer/types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Repeat, RotateCcw, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useExpenseSplits } from "../../hooks/useExpenseSplits.ts";
import { useFormat } from "../../hooks/useFormat.ts";
import type { HouseholdData } from "../../hooks/useHouseholdData.ts";
import { deleteExpense } from "../../lib/api.ts";
import { invalidateAmounts } from "../../lib/invalidate-household.ts";
import { mutationToastHandlers } from "../../lib/toast.ts";
import { ExpenseEditModal } from "../expenses/ExpenseEditModal.tsx";
import { MakeRecurringModal } from "../expenses/MakeRecurringModal.tsx";
import { SplitForm } from "../forms/SplitForm.tsx";
import { ConfirmModal } from "../ui/ConfirmModal.tsx";
import { Modal } from "../ui/Modal.tsx";
import { CategoryIcon } from "./CategoryIcon.tsx";
import { PhoneDetailLine } from "./PhoneUi.tsx";
import { phoneMuted, phoneQuiet } from "./phone-classes.ts";

type Stage = "detail" | "edit" | "recurring" | "delete";

function SplitsBlock({
  expense,
  householdId,
  data,
}: {
  expense: Expense;
  householdId: string;
  data: HouseholdData;
}) {
  const { t } = useTranslation("expenses");
  const { t: tCommon } = useTranslation("common");
  const { formatCurrency, formatPercent } = useFormat();
  const [customizing, setCustomizing] = useState(false);
  const { splitsQuery, splits, isComplete, participants, initialSplits, saveMutation, resetMutation } =
    useExpenseSplits(householdId, expense.id, data.tenants);
  const isCustom = saveMutation.isSuccess || (expense.splitMode === "custom" && !resetMutation.isSuccess);

  return (
    <section className="rounded-3xl bg-[#f5f4f0] px-4 py-2">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h3 className="text-[15px] font-bold text-stone-900">{tCommon("split")}</h3>
        <span className={`text-[13px] ${phoneMuted}`}>
          {isCustom ? tCommon("customSplit") : tCommon("defaultSplit")}
        </span>
      </div>
      {splitsQuery.isLoading && (
        <p className={`pb-3 text-sm ${phoneMuted}`}>{tCommon("loadingSplits")}</p>
      )}
      <ul>
        {splits.map((split) => (
          <li key={split.id} className="flex min-h-10 items-center justify-between gap-3 text-[15px]">
            <span className="min-w-0 truncate">
              {data.tenantNameById.get(split.tenantId) ?? tCommon("unknown")}
              {split.percentage !== undefined && (
                <span className={phoneMuted}> · {formatPercent(split.percentage)}</span>
              )}
            </span>
            <span className="font-bold tabular-nums">{formatCurrency(split.amount)}</span>
          </li>
        ))}
      </ul>
      {data.canEdit && splitsQuery.isSuccess && !isComplete && participants.length > 1 && (
        <>
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary"
            aria-expanded={customizing}
            onClick={() => setCustomizing((value) => !value)}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            {t("customizeSplits")}
          </button>
          {customizing && (
            <SplitForm
              tenants={participants}
              initialSplits={initialSplits}
              onSubmit={(input) =>
                saveMutation.mutate(input, { onSuccess: () => setCustomizing(false) })
              }
              isPending={saveMutation.isPending}
            />
          )}
        </>
      )}
      {data.canEdit && isCustom && (
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary disabled:opacity-50"
          disabled={resetMutation.isPending}
          onClick={() => resetMutation.mutate()}
        >
          <RotateCcw className="h-4 w-4" aria-hidden />
          {resetMutation.isPending ? tCommon("resetting") : t("resetToDefault")}
        </button>
      )}
    </section>
  );
}

/** Everything one expense offers: its details first, then edit, make recurring or delete. */
export function ExpenseSheets({
  expense,
  householdId,
  data,
  onClose,
}: {
  expense: Expense;
  householdId: string;
  data: HouseholdData;
  onClose: () => void;
}) {
  const { t } = useTranslation("expenses");
  const { t: tCommon } = useTranslation("common");
  const { t: tToast } = useTranslation("toast");
  const { t: tRecurring } = useTranslation("recurring");
  const { t: tPhone } = useTranslation("phone");
  const { formatCurrency, formatDate } = useFormat();
  const queryClient = useQueryClient();
  const [stage, setStage] = useState<Stage>("detail");
  const { canEdit, isSolo, activeTenants, categories, categoryById, categoryLabel, tenantNameById } =
    data;
  const category = categoryById.get(expense.categoryId);

  const deleteMutation = useMutation({
    mutationFn: deleteExpense,
    ...mutationToastHandlers({
      successMessage: tToast("expenseDeleted"),
      onSuccess: () => {
        invalidateAmounts(queryClient, householdId);
        onClose();
      },
    }),
  });

  if (stage === "edit") {
    return (
      <ExpenseEditModal
        expense={expense}
        householdId={householdId}
        categories={categories}
        tenants={activeTenants}
        isSolo={isSolo}
        open
        onClose={onClose}
      />
    );
  }

  if (stage === "recurring") {
    return (
      <MakeRecurringModal
        expense={expense}
        householdId={householdId}
        categories={categories}
        tenants={activeTenants}
        onClose={onClose}
      />
    );
  }

  if (stage === "delete") {
    return (
      <ConfirmModal
        isOpen
        title={t("deleteExpenseTitle")}
        message={t("deleteExpenseMessage", { description: expense.description })}
        onConfirm={() => deleteMutation.mutate(expense.id)}
        onCancel={() => setStage("detail")}
        isLoading={deleteMutation.isPending}
      />
    );
  }

  return (
    <Modal title={tPhone("expense")} open onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-col items-center text-center">
          <CategoryIcon category={category} size="lg" />
          <p className="mt-3 max-w-full text-base font-semibold break-words text-stone-900">
            {expense.description}
          </p>
          <p className="text-[40px] leading-tight font-bold tracking-[-0.03em] tabular-nums text-stone-900">
            {formatCurrency(expense.amount)}
          </p>
        </div>
        <dl className="rounded-3xl bg-[#f5f4f0] px-4 py-2">
          <PhoneDetailLine label={tCommon("category")}>
            {category ? categoryLabel(category) : tCommon("unknown")}
          </PhoneDetailLine>
          <PhoneDetailLine label={tCommon("date")}>{formatDate(expense.date)}</PhoneDetailLine>
          {!isSolo && (
            <PhoneDetailLine label={tCommon("paidBy")}>
              {tenantNameById.get(expense.paidByTenantId) ?? tCommon("dash")}
            </PhoneDetailLine>
          )}
          {expense.recurringExpenseId && (
            <PhoneDetailLine label={tCommon("frequency")}>
              <span className="inline-flex items-center gap-1.5">
                <Repeat className="h-4 w-4" strokeWidth={2} aria-hidden />
                {tRecurring("isRecurring")}
              </span>
            </PhoneDetailLine>
          )}
        </dl>
        {!isSolo && <SplitsBlock expense={expense} householdId={householdId} data={data} />}
        {canEdit && (
          <div className="space-y-2.5">
            <button type="button" className={phoneQuiet} onClick={() => setStage("edit")}>
              <Pencil className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
              {tCommon("edit")}
            </button>
            {!expense.recurringExpenseId && activeTenants.length > 0 && (
              <button type="button" className={phoneQuiet} onClick={() => setStage("recurring")}>
                <Repeat className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
                {tRecurring("makeRecurring")}
              </button>
            )}
            <button
              type="button"
              className={`${phoneQuiet} text-[#b01c3a]`}
              onClick={() => setStage("delete")}
            >
              <Trash2 className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
              {tCommon("delete")}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
