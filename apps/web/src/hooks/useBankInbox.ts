import type { BankTransaction, CreateExpensePayload } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { showUndoToast } from "../components/ui/UndoToast.tsx";
import { useDeploymentMode } from "../contexts/DeploymentModeContext.tsx";
import {
  getBankTransactions,
  ignoreBankTransaction,
  importBankTransaction,
  restoreBankTransaction,
} from "../lib/api.ts";
import { formatCurrency } from "../lib/format.ts";
import { invalidateAmounts } from "../lib/invalidate-household.ts";
import { queryKeys } from "../lib/query-keys.ts";
import { showMutationError } from "../lib/toast.ts";
import { useHouseholdPermissions } from "./useHouseholdPermissions.ts";

/** Bank lines from the signed-in member's connected accounts, waiting to be added or ignored. */
export function useBankInbox(householdId: string) {
  const { t, i18n } = useTranslation("bank");
  const { t: tCommon } = useTranslation("common");
  const { bankingEnabled } = useDeploymentMode();
  const { canUseBank } = useHouseholdPermissions(householdId);
  const queryClient = useQueryClient();
  const locale = i18n.language;
  const key = queryKeys.bankTransactions(householdId);
  const enabled = Boolean(householdId) && bankingEnabled && canUseBank;

  const transactionsQuery = useQuery({
    queryKey: key,
    queryFn: () => getBankTransactions(householdId, "pending"),
    enabled,
  });

  const refreshLines = () => {
    void queryClient.invalidateQueries({ queryKey: key });
  };

  const formatAmount = (line: BankTransaction) =>
    line.currency === "EUR"
      ? formatCurrency(line.amount, locale)
      : `${line.amount.toFixed(2)} ${line.currency}`;

  const importMutation = useMutation({
    mutationFn: ({ transactionId, input }: { transactionId: string; input: CreateExpensePayload }) =>
      importBankTransaction(householdId, transactionId, input),
    onSuccess: () => {
      toast.success(t("imported"));
      refreshLines();
      invalidateAmounts(queryClient, householdId);
    },
    onError: showMutationError,
  });

  const restoreMutation = useMutation({
    mutationFn: (transactionId: string) => restoreBankTransaction(householdId, transactionId),
    onSuccess: () => toast.success(t("restored")),
    onError: showMutationError,
    onSettled: refreshLines,
  });

  const ignoreMutation = useMutation({
    mutationFn: (line: BankTransaction) => ignoreBankTransaction(householdId, line.id),
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<BankTransaction[]>(key);
      queryClient.setQueryData<BankTransaction[]>(key, (current) =>
        current?.filter((line) => line.id !== id),
      );
      return { previous };
    },
    onError: (error, _line, context) => {
      if (context?.previous) {
        queryClient.setQueryData(key, context.previous);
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
    onSettled: refreshLines,
  });

  return {
    enabled,
    transactionsQuery,
    lines: transactionsQuery.data ?? [],
    formatAmount,
    importMutation,
    ignore: (line: BankTransaction) => ignoreMutation.mutate(line),
    isIgnoring: (line: BankTransaction) =>
      ignoreMutation.isPending && ignoreMutation.variables.id === line.id,
  };
}
