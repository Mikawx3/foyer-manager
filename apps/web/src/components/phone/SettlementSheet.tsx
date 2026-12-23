import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { HouseholdData } from "../../hooks/useHouseholdData.ts";
import { createSettlement } from "../../lib/api.ts";
import { invalidateAmounts } from "../../lib/invalidate-household.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import type { SuggestedSettlement } from "../../lib/suggested-settlements.ts";
import { mutationToastHandlers } from "../../lib/toast.ts";
import { SettlementModal, type SettlementModalDraft } from "../balances/SettlementModal.tsx";

interface SettlementSheetProps {
  householdId: string;
  data: HouseholdData;
  /** A debt to settle as it is, or null to choose who paid whom. */
  suggestion: SuggestedSettlement | null;
  onClose: () => void;
}

/** Records a repayment. Mounted only while it is open, so it always starts from fresh values. */
export function SettlementSheet({ householdId, data, suggestion, onClose }: SettlementSheetProps) {
  const { t: tToast } = useTranslation("toast");
  const queryClient = useQueryClient();
  const { activeTenants, tenantNameById } = data;
  const people = suggestion ? data.tenants : activeTenants;

  const [draft, setDraft] = useState<SettlementModalDraft>(() =>
    suggestion
      ? {
          mode: "suggested",
          fromTenantId: suggestion.fromTenantId,
          toTenantId: suggestion.toTenantId,
          fromName: tenantNameById.get(suggestion.fromTenantId),
          toName: tenantNameById.get(suggestion.toTenantId),
        }
      : {
          mode: "manual",
          fromTenantId: activeTenants[0]?.id ?? "",
          toTenantId: activeTenants[1]?.id ?? "",
        },
  );
  const [amount, setAmount] = useState(suggestion ? String(suggestion.amount) : "");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  const mutation = useMutation({
    mutationFn: (value: number) =>
      createSettlement(householdId, {
        fromTenantId: draft.fromTenantId,
        toTenantId: draft.toTenantId,
        amount: value,
        note: note.trim() || undefined,
        date: new Date(`${date}T12:00:00.000Z`).toISOString(),
      }),
    ...mutationToastHandlers({
      successMessage: tToast("settlementRecorded"),
      onSuccess: () => {
        invalidateAmounts(queryClient, householdId);
        void queryClient.invalidateQueries({ queryKey: queryKeys.settlements(householdId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.household(householdId) });
        onClose();
      },
    }),
  });

  return (
    <SettlementModal
      isOpen
      draft={draft}
      tenants={people.map((tenant) => ({
        id: tenant.id,
        name: tenantNameById.get(tenant.id) ?? tenant.name,
      }))}
      amount={amount}
      note={note}
      date={date}
      onFromChange={(fromTenantId) =>
        setDraft((current) => ({
          ...current,
          fromTenantId,
          toTenantId:
            current.toTenantId === fromTenantId
              ? (people.find((tenant) => tenant.id !== fromTenantId)?.id ?? "")
              : current.toTenantId,
        }))
      }
      onToChange={(toTenantId) => setDraft((current) => ({ ...current, toTenantId }))}
      onAmountChange={setAmount}
      onNoteChange={setNote}
      onDateChange={setDate}
      onConfirm={(value) => mutation.mutate(value)}
      onCancel={onClose}
      isLoading={mutation.isPending}
    />
  );
}
