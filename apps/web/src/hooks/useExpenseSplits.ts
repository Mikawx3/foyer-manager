import type { Tenant } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { createSplits, getSplits, resetExpenseSplits } from "../lib/api.ts";
import {
  initialSplitsFromExpenseSplits,
  isExpenseSplitsComplete,
  splitParticipantsFromExpenseSplits,
} from "../lib/expense-splits.ts";
import { invalidateAmounts } from "../lib/invalidate-household.ts";
import { queryKeys } from "../lib/query-keys.ts";
import { mutationToastHandlers } from "../lib/toast.ts";

/** How one expense is shared between the members, and the two ways to change it. */
export function useExpenseSplits(householdId: string, expenseId: string, tenants: Tenant[]) {
  const { t: tToast } = useTranslation("toast");
  const queryClient = useQueryClient();

  const splitsQuery = useQuery({
    queryKey: queryKeys.splits(expenseId),
    queryFn: () => getSplits(expenseId),
    enabled: tenants.length > 0,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.splits(expenseId) });
    invalidateAmounts(queryClient, householdId);
  };

  const saveMutation = useMutation({
    mutationFn: (input: { splits: { tenantId: string; percentage: number }[] }) =>
      createSplits(expenseId, input),
    ...mutationToastHandlers({ successMessage: tToast("splitsSaved"), onSuccess: refresh }),
  });

  const resetMutation = useMutation({
    mutationFn: () => resetExpenseSplits(expenseId),
    ...mutationToastHandlers({ successMessage: tToast("splitsResetToDefault"), onSuccess: refresh }),
  });

  const splits = useMemo(() => splitsQuery.data ?? [], [splitsQuery.data]);
  // A member who has left only counts on the expenses they took part in.
  const people = useMemo(
    () =>
      tenants.filter(
        (tenant) => tenant.active || splits.some((split) => split.tenantId === tenant.id),
      ),
    [tenants, splits],
  );
  const participants = useMemo(
    () => splitParticipantsFromExpenseSplits(people, splits),
    [people, splits],
  );

  return {
    splitsQuery,
    splits,
    isComplete: isExpenseSplitsComplete(splits, people),
    participants,
    initialSplits: useMemo(
      () => initialSplitsFromExpenseSplits(participants, splits),
      [participants, splits],
    ),
    saveMutation,
    resetMutation,
  };
}
