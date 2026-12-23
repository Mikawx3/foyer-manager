import type { Category, Expense, Tenant } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ExpenseForm } from "../forms/ExpenseForm.tsx";
import { Modal } from "../ui/Modal.tsx";
import { getSplits, updateExpense } from "../../lib/api.ts";
import { invalidateAmounts } from "../../lib/invalidate-household.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import { mutationToastHandlers } from "../../lib/toast.ts";
import type { UpdateExpenseForm } from "../../lib/schemas.ts";

interface ExpenseEditModalProps {
  expense: Expense;
  householdId: string;
  categories: Category[];
  tenants: Tenant[];
  isSolo?: boolean;
  open: boolean;
  onClose: () => void;
}

export function ExpenseEditModal({
  expense,
  householdId,
  categories,
  tenants,
  isSolo = false,
  open,
  onClose,
}: ExpenseEditModalProps) {
  const { t } = useTranslation("expenses");
  const { t: tCommon } = useTranslation("common");
  const { t: tToast } = useTranslation("toast");
  const queryClient = useQueryClient();

  const splitsQuery = useQuery({
    queryKey: queryKeys.splits(expense.id),
    queryFn: () => getSplits(expense.id),
    enabled: open && tenants.length > 0,
  });

  const initialParticipantIds = useMemo(() => {
    const splits = splitsQuery.data ?? [];
    if (splits.length === 0) {
      return tenants.map((tenant) => tenant.id);
    }
    const fromSplits = splits
      .filter((split) => (split.percentage ?? 0) > 0)
      .map((split) => split.tenantId);
    if (fromSplits.length > 0) {
      return fromSplits;
    }
    return tenants.map((tenant) => tenant.id);
  }, [splitsQuery.data, tenants]);

  const initialSplits = useMemo(
    () =>
      (splitsQuery.data ?? [])
        .filter((split) => split.percentage !== undefined)
        .map((split) => ({
          tenantId: split.tenantId,
          percentage: split.percentage ?? 0,
        })),
    [splitsQuery.data],
  );

  const updateMutation = useMutation({
    mutationFn: (data: UpdateExpenseForm) => updateExpense(expense.id, data),
    ...mutationToastHandlers({
      successMessage: tToast("expenseUpdated"),
      onSuccess: () => {
        invalidateAmounts(queryClient, householdId);
        void queryClient.invalidateQueries({ queryKey: queryKeys.splits(expense.id) });
        onClose();
      },
    }),
  });

  return (
    <Modal title={t("editExpense")} open={open} onClose={onClose} size="xl" fullHeightMobile>
      {splitsQuery.isLoading && (
        <p className="text-sm text-stone-500">{tCommon("loadingSplitDetails")}</p>
      )}
      {splitsQuery.isSuccess && (
        <ExpenseForm
          variant="edit"
          layout="dialog"
          showHeading={false}
          householdId={householdId}
          categories={categories}
          tenants={tenants}
          isSolo={isSolo}
          initialExpense={expense}
          initialParticipantIds={initialParticipantIds}
          initialSplits={initialSplits}
          onSubmit={(data) => updateMutation.mutate(data as UpdateExpenseForm)}
          isPending={updateMutation.isPending}
        />
      )}
    </Modal>
  );
}
