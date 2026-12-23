import type { BankTransaction, Category, CreateExpensePayload, Tenant } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  getBankTransactions,
  ignoreBankTransaction,
  importBankTransaction,
  restoreBankTransaction,
} from "../../lib/api.ts";
import { formatCurrency, formatDate } from "../../lib/format.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import type { CreateExpenseForm, UpdateExpenseForm } from "../../lib/schemas.ts";
import { showMutationError } from "../../lib/toast.ts";
import { btnSecondary, card } from "../../lib/ui-classes.ts";
import { ExpenseForm } from "../forms/ExpenseForm.tsx";
import { Modal } from "../ui/Modal.tsx";
import { showUndoToast } from "../ui/UndoToast.tsx";

const COLLAPSED_COUNT = 5;

interface BankInboxSectionProps {
  householdId: string;
  categories: Category[];
  tenants: Tenant[];
  isSolo: boolean;
  onCreateCategory: (input: { name: string }) => Promise<Category>;
}

/** Bank lines from the signed-in member's connected accounts, waiting to be added or ignored. */
export function BankInboxSection({
  householdId,
  categories,
  tenants,
  isSolo,
  onCreateCategory,
}: BankInboxSectionProps) {
  const { t, i18n } = useTranslation("bank");
  const { t: tCommon } = useTranslation("common");
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<BankTransaction | null>(null);
  const [expanded, setExpanded] = useState(false);
  const locale = i18n.language;

  const transactionsQuery = useQuery({
    queryKey: queryKeys.bankTransactions(householdId),
    queryFn: () => getBankTransactions(householdId, "pending"),
    enabled: Boolean(householdId),
  });

  const refreshAfterImport = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.bankTransactions(householdId) });
    void queryClient.invalidateQueries({ queryKey: ["expenses", householdId] });
    void queryClient.invalidateQueries({ queryKey: ["expense-stats", householdId] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.balances(householdId) });
  };

  const importMutation = useMutation({
    mutationFn: ({ transactionId, input }: { transactionId: string; input: CreateExpensePayload }) =>
      importBankTransaction(householdId, transactionId, input),
    onSuccess: () => {
      toast.success(t("imported"));
      setSelected(null);
      refreshAfterImport();
    },
    onError: showMutationError,
  });

  const formatAmount = (line: BankTransaction) =>
    line.currency === "EUR"
      ? formatCurrency(line.amount, locale)
      : `${line.amount.toFixed(2)} ${line.currency}`;

  const restoreMutation = useMutation({
    mutationFn: (transactionId: string) => restoreBankTransaction(householdId, transactionId),
    onSuccess: () => toast.success(t("restored")),
    onError: showMutationError,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.bankTransactions(householdId) });
    },
  });

  const ignoreMutation = useMutation({
    mutationFn: (line: BankTransaction) => ignoreBankTransaction(householdId, line.id),
    onMutate: async ({ id }) => {
      const key = queryKeys.bankTransactions(householdId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<BankTransaction[]>(key);
      queryClient.setQueryData<BankTransaction[]>(key, (current) =>
        current?.filter((line) => line.id !== id),
      );
      return { previous };
    },
    onError: (error, _line, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.bankTransactions(householdId), context.previous);
      }
      showMutationError(error);
    },
    onSuccess: (_result, line) =>
      showUndoToast({
        message: t("ignored"),
        detail: `${formatAmount(line)} · ${line.label}`,
        undoLabel: tCommon("undo"),
        onUndo: () => restoreMutation.mutate(line.id),
      }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.bankTransactions(householdId) });
    },
  });

  const lines = transactionsQuery.data ?? [];
  if (lines.length === 0) {
    return null;
  }
  const visible = expanded ? lines : lines.slice(0, COLLAPSED_COUNT);

  const handleSubmit = async (data: CreateExpenseForm | UpdateExpenseForm) => {
    if (!selected || !("householdId" in data)) {
      return;
    }
    await importMutation.mutateAsync({ transactionId: selected.id, input: data });
  };

  return (
    <section className={`${card} space-y-3`} aria-labelledby="bank-inbox-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="bank-inbox-title" className="flex items-center gap-2 text-base font-semibold text-stone-900">
            <Landmark className="h-4 w-4 text-primary" strokeWidth={2} aria-hidden />
            {t("inboxTitle")}
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {lines.length}
            </span>
          </h2>
          <p className="mt-1 text-sm text-stone-600">{t("inboxHint")}</p>
        </div>
        <Link to={`/households/${householdId}/settings/bank`} className={`${btnSecondary} min-h-0`}>
          {t("manage")}
        </Link>
      </div>

      <ul className="divide-y divide-stone-100">
        {visible.map((line) => (
          <li key={line.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-stone-900">{line.label}</p>
              <p className="text-xs text-stone-500">
                {formatDate(line.bookingDate, locale)} · {line.aspspName}
              </p>
              {line.possibleMatch && (
                <p className="mt-0.5 text-xs text-amber-700">
                  {t("possibleMatch", {
                    description: line.possibleMatch.description,
                    date: formatDate(line.possibleMatch.date, locale),
                  })}
                </p>
              )}
            </div>
            <span className="font-mono text-sm font-semibold tabular-nums text-stone-900">
              {formatAmount(line)}
            </span>
            <div className="flex gap-3">
              <button
                type="button"
                className={`${btnSecondary} min-h-9`}
                onClick={() => ignoreMutation.mutate(line)}
                disabled={ignoreMutation.isPending && ignoreMutation.variables.id === line.id}
              >
                <span className="text-stone-500">{t("ignore")}</span>
              </button>
              <button
                type="button"
                className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-sm font-medium text-white hover:bg-primary-hover active:scale-[0.98]"
                onClick={() => setSelected(line)}
              >
                {t("add")}
              </button>
            </div>
          </li>
        ))}
      </ul>

      {lines.length > COLLAPSED_COUNT && (
        <button type="button" className={btnSecondary} onClick={() => setExpanded((value) => !value)}>
          {expanded ? t("showLess") : t("showMore", { count: lines.length - COLLAPSED_COUNT })}
        </button>
      )}

      {selected && (
        <Modal
          title={t("addFromBank")}
          open
          onClose={() => setSelected(null)}
          fullHeightMobile
          size="xl"
        >
          <ExpenseForm
            key={selected.id}
            layout="dialog"
            showHeading={false}
            householdId={householdId}
            categories={categories}
            tenants={tenants}
            isSolo={isSolo}
            prefill={{
              amount: selected.amount,
              description: selected.label,
              date: selected.bookingDate.slice(0, 10),
              paidByTenantId: selected.ownerTenantId,
            }}
            onSubmit={handleSubmit}
            onCreateCategory={onCreateCategory}
            isPending={importMutation.isPending}
          />
        </Modal>
      )}
    </section>
  );
}
