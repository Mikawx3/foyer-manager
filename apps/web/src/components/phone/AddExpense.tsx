import type { Category } from "@foyer/types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useHouseholdData } from "../../hooks/useHouseholdData.ts";
import { createCategory, createExpense, getExpenses } from "../../lib/api.ts";
import { currentMonthValue } from "../../lib/expense-list-filters.ts";
import { markFirstExpenseSaved } from "../../lib/guest-account-prompt.ts";
import { invalidateAmounts } from "../../lib/invalidate-household.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import type { CreateExpenseForm, UpdateExpenseForm } from "../../lib/schemas.ts";
import { mutationToastHandlers } from "../../lib/toast.ts";
import { ExpenseForm } from "../forms/ExpenseForm.tsx";
import { Modal } from "../ui/Modal.tsx";

/** Creates a category from inside the expense form and makes it available at once. */
export function useCreateCategory(householdId: string) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: createCategory,
    onSuccess: (created) => {
      queryClient.setQueryData<Category[]>(queryKeys.categories(householdId), (current) => {
        if (!current) {
          return [created];
        }
        return current.some((category) => category.id === created.id)
          ? current
          : [...current, created];
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.categories(householdId) });
    },
  });
  return {
    isPending: mutation.isPending,
    create: ({ name }: { name: string }) => mutation.mutateAsync({ name, householdId }),
  };
}

const AddExpenseContext = createContext<{ canAdd: boolean; open: () => void }>({
  canAdd: false,
  open: () => undefined,
});

export function useAddExpense() {
  return useContext(AddExpenseContext);
}

/** The "+" of the bottom bar works from every tab, so the form lives above them. */
export function AddExpenseProvider({
  householdId,
  children,
}: {
  householdId: string;
  children: ReactNode;
}) {
  const { t } = useTranslation("expenses");
  const { t: tToast } = useTranslation("toast");
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const { canEdit, isGuest, activeTenants, categories, isSolo, isLoading } =
    useHouseholdData(householdId);
  const newCategory = useCreateCategory(householdId);
  const canAdd = !isLoading && activeTenants.length > 0;

  const createMutation = useMutation({
    mutationFn: createExpense,
    ...mutationToastHandlers({
      successMessage: tToast("expenseRecorded"),
      onSuccess: () => {
        invalidateAmounts(queryClient, householdId);
        setIsOpen(false);
      },
    }),
  });

  const handleSubmit = async (data: CreateExpenseForm | UpdateExpenseForm) => {
    if (!("householdId" in data)) {
      return;
    }
    // Only a guest is offered to keep their access after a first expense.
    const isFirst =
      isGuest &&
      (await getExpenses(householdId, { page: 1, limit: 1, month: currentMonthValue() })
        .then((result) => result.total === 0)
        .catch(() => false));
    await createMutation.mutateAsync(data);
    if (isFirst) {
      markFirstExpenseSaved();
    }
  };

  const value = useMemo(() => ({ canAdd, open: () => setIsOpen(true) }), [canAdd]);

  return (
    <AddExpenseContext.Provider value={value}>
      {children}
      {canAdd && (
        <Modal
          title={t("newExpense")}
          open={isOpen}
          onClose={() => setIsOpen(false)}
          fullHeightMobile
          size="xl"
        >
          <ExpenseForm
            layout="dialog"
            showHeading={false}
            householdId={householdId}
            categories={categories}
            tenants={activeTenants}
            isSolo={isSolo}
            onSubmit={handleSubmit}
            onCreateCategory={canEdit ? newCategory.create : undefined}
            isPending={createMutation.isPending || newCategory.isPending}
          />
        </Modal>
      )}
    </AddExpenseContext.Provider>
  );
}
