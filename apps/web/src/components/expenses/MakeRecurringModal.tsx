import type { Category, Expense, Tenant } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  createRecurringExpense,
  getApiErrorMessage,
  getRecurringExpenses,
  getSplits,
} from "../../lib/api.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import { findSimilarRecurring, recurringPrefillFromExpense } from "../../lib/recurring-prefill.ts";
import type { CreateRecurringExpenseForm } from "../../lib/schemas.ts";
import { mutationToastHandlers } from "../../lib/toast.ts";
import { RecurringExpenseForm } from "../forms/RecurringExpenseForm.tsx";
import { ErrorMessage } from "../ui/ErrorMessage.tsx";
import { Modal } from "../ui/Modal.tsx";
import { ListSkeleton } from "../ui/Skeleton.tsx";

interface MakeRecurringModalProps {
  expense: Expense;
  householdId: string;
  categories: Category[];
  /** Active members only. */
  tenants: Tenant[];
  onClose: () => void;
}

/** Creates a recurring rule from a recorded expense. The expense itself is left untouched. */
export function MakeRecurringModal({
  expense,
  householdId,
  categories,
  tenants,
  onClose,
}: MakeRecurringModalProps) {
  const { t } = useTranslation("recurring");
  const { t: tToast } = useTranslation("toast");
  const queryClient = useQueryClient();

  const splitsQuery = useQuery({
    queryKey: queryKeys.splits(expense.id),
    queryFn: () => getSplits(expense.id),
  });
  const rulesQuery = useQuery({
    queryKey: queryKeys.recurringExpenses(householdId),
    queryFn: () => getRecurringExpenses(householdId),
  });

  const prefill = useMemo(
    () =>
      splitsQuery.data
        ? recurringPrefillFromExpense(expense, splitsQuery.data, tenants)
        : undefined,
    [expense, splitsQuery.data, tenants],
  );
  const similar = findSimilarRecurring(expense, rulesQuery.data ?? []);

  const createMutation = useMutation({
    mutationFn: (input: CreateRecurringExpenseForm) => createRecurringExpense(householdId, input),
    ...mutationToastHandlers({
      successMessage: tToast("recurringCreated"),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.recurringExpenses(householdId) });
        void queryClient.invalidateQueries({ queryKey: ["expenses", householdId] });
        void queryClient.invalidateQueries({ queryKey: queryKeys.balances(householdId) });
        onClose();
      },
    }),
  });

  return (
    <Modal title={t("makeRecurring")} open onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-stone-600">{t("makeRecurringHint")}</p>
        {similar && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status">
            {t("alreadyRecurring", { title: similar.title })}
          </p>
        )}
        {splitsQuery.isLoading && <ListSkeleton rows={3} />}
        {splitsQuery.isError && (
          <ErrorMessage
            message={getApiErrorMessage(splitsQuery.error)}
            onRetry={() => splitsQuery.refetch()}
          />
        )}
        {prefill && (
          <RecurringExpenseForm
            householdId={householdId}
            categories={categories}
            tenants={tenants}
            prefill={prefill}
            onSubmit={(data) => createMutation.mutate(data)}
            isPending={createMutation.isPending}
          />
        )}
      </div>
    </Modal>
  );
}
