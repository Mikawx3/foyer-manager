import type { Category, RecurringExpense, Tenant } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RecurringExpenseForm } from "../forms/RecurringExpenseForm.tsx";
import { RecurringList } from "../app/RecurringList.tsx";
import { ConfirmModal } from "../ui/ConfirmModal.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { ErrorMessage } from "../ui/ErrorMessage.tsx";
import { Modal } from "../ui/Modal.tsx";
import { ListSkeleton } from "../ui/Skeleton.tsx";
import {
  createRecurringExpense,
  deleteRecurringExpense,
  getApiErrorMessage,
  getRecurringExpenses,
  updateRecurringExpense,
} from "../../lib/api.ts";
import { invalidateAmounts } from "../../lib/invalidate-household.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import type { CreateRecurringExpenseForm } from "../../lib/schemas.ts";
import { mutationToastHandlers } from "../../lib/toast.ts";
import { btnPrimary } from "../../lib/ui-classes.ts";

function dueStatus(nextDueDate: string): "due" | "overdue" | null {
  const due = new Date(nextDueDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  if (due.getTime() === today.getTime()) {
    return "due";
  }
  if (due < today) {
    return "overdue";
  }
  return null;
}

interface RecurringExpensesSectionProps {
  householdId: string;
  categories: Category[];
  tenants: Tenant[];
  canEdit: boolean;
}

export function RecurringExpensesSection({
  householdId,
  categories,
  tenants,
  canEdit,
}: RecurringExpensesSectionProps) {
  const { t } = useTranslation("recurring");
  const { t: tCommon } = useTranslation("common");
  const { t: tToast } = useTranslation("toast");
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringExpense | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    title: string;
    generatedExpenseCount: number;
  } | null>(null);
  const [alsoDeleteExpenses, setAlsoDeleteExpenses] = useState(false);

  const openDeleteConfirm = (item: RecurringExpense) => {
    setAlsoDeleteExpenses(false);
    setPendingDelete({
      id: item.id,
      title: item.title,
      generatedExpenseCount: item.generatedExpenseCount,
    });
  };

  const categoryById = new Map(categories.map((category) => [category.id, category]));

  const recurringQuery = useQuery({
    queryKey: queryKeys.recurringExpenses(householdId),
    queryFn: () => getRecurringExpenses(householdId),
    enabled: Boolean(householdId),
  });

  const invalidateRecurringSideEffects = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.recurringExpenses(householdId) });
    invalidateAmounts(queryClient, householdId);
  };

  const createMutation = useMutation({
    mutationFn: (input: CreateRecurringExpenseForm) =>
      createRecurringExpense(householdId, {
        ...input,
        ...(input.category !== "" && { category: input.category }),
      }),
    ...mutationToastHandlers({
      successMessage: tToast("recurringCreated"),
      onSuccess: () => {
        setModalOpen(false);
        invalidateRecurringSideEffects();
      },
    }),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      input,
      active,
    }: {
      id: string;
      input: CreateRecurringExpenseForm;
      active?: boolean;
    }) =>
      updateRecurringExpense(householdId, id, {
        ...input,
        ...(input.category !== "" && { category: input.category }),
        ...(active !== undefined && { active }),
      }),
    ...mutationToastHandlers({
      successMessage: tToast("recurringUpdated"),
      onSuccess: () => {
        setEditing(null);
        invalidateRecurringSideEffects();
      },
    }),
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, deleteExpenses }: { id: string; deleteExpenses: boolean }) =>
      deleteRecurringExpense(householdId, id, { deleteExpenses }),
    ...mutationToastHandlers({
      successMessage: tToast("recurringDeleted"),
      onSuccess: () => {
        setPendingDelete(null);
        invalidateRecurringSideEffects();
      },
    }),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      updateRecurringExpense(householdId, id, { active }),
    ...mutationToastHandlers({
      successMessage: tToast("statusUpdated"),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.recurringExpenses(householdId) });
      },
    }),
  });

  const canAdd = canEdit && tenants.length > 0 && categories.length > 0;

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-600 app:px-1 app:text-[15px]">{t("sectionDescription")}</p>
        {canAdd && (
          <button
            type="button"
            className={`${btnPrimary} inline-flex items-center gap-2 phone:w-full phone:justify-center`}
            onClick={() => setModalOpen(true)}
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            {t("addRecurringExpense")}
          </button>
        )}
      </div>

      {recurringQuery.isLoading && <ListSkeleton rows={3} />}
      {recurringQuery.isError && (
        <ErrorMessage
          message={getApiErrorMessage(recurringQuery.error)}
          onRetry={() => recurringQuery.refetch()}
        />
      )}
      {recurringQuery.isSuccess && recurringQuery.data.length === 0 && (
        <EmptyState
          title={t("noRecurringTitle")}
          description={t("noRecurringDescription")}
        />
      )}
      {recurringQuery.isSuccess && recurringQuery.data.length > 0 && (
        <RecurringList
          items={recurringQuery.data}
          categoryById={categoryById}
          dueStatus={dueStatus}
          canEdit={canEdit}
          isToggling={toggleActiveMutation.isPending}
          onEdit={setEditing}
          onToggle={(item) => toggleActiveMutation.mutate({ id: item.id, active: !item.active })}
          onDelete={openDeleteConfirm}
        />
      )}

      <Modal title={t("addRecurringExpense")} open={modalOpen} onClose={() => setModalOpen(false)}>
        <RecurringExpenseForm
          householdId={householdId}
          categories={categories}
          tenants={tenants}
          onSubmit={(data) => createMutation.mutate(data)}
          isPending={createMutation.isPending}
        />
      </Modal>

      {editing && (
        <Modal title={t("editRecurringExpense")} open={editing !== null} onClose={() => setEditing(null)}>
          <RecurringExpenseForm
            householdId={householdId}
            categories={categories}
            tenants={tenants}
            initialRecurring={editing}
            onSubmit={(data) => updateMutation.mutate({ id: editing.id, input: data })}
            isPending={updateMutation.isPending}
            submitLabel={updateMutation.isPending ? tCommon("saving") : t("saveChanges")}
          />
        </Modal>
      )}

      <ConfirmModal
        isOpen={pendingDelete !== null}
        title={t("deleteRecurringTitle")}
        message={
          pendingDelete
            ? pendingDelete.generatedExpenseCount > 0
              ? t("deleteRecurringWithGenerated", {
                  title: pendingDelete.title,
                  count: pendingDelete.generatedExpenseCount,
                })
              : t("deleteRecurringSimple", { title: pendingDelete.title })
            : ""
        }
        onConfirm={() => {
          if (pendingDelete) {
            deleteMutation.mutate({
              id: pendingDelete.id,
              deleteExpenses:
                pendingDelete.generatedExpenseCount > 0 && alsoDeleteExpenses,
            });
          }
        }}
        onCancel={() => setPendingDelete(null)}
        isLoading={deleteMutation.isPending}
      >
        {pendingDelete && pendingDelete.generatedExpenseCount > 0 && (
          <label className="mt-4 flex cursor-pointer items-start gap-3 text-base text-stone-700 md:text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 accent-red-600"
              checked={alsoDeleteExpenses}
              disabled={deleteMutation.isPending}
              onChange={(event) => setAlsoDeleteExpenses(event.target.checked)}
            />
            <span>
              {t("deleteRecurringAlsoExpenses", { count: pendingDelete.generatedExpenseCount })}
            </span>
          </label>
        )}
      </ConfirmModal>
    </div>
  );
}
