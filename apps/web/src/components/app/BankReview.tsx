import type { BankTransaction } from "@foyer/types";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useBankInbox } from "../../hooks/useBankInbox.ts";
import { useFormat } from "../../hooks/useFormat.ts";
import type { HouseholdData } from "../../hooks/useHouseholdData.ts";
import { getApiErrorMessage } from "../../lib/api.ts";
import { formatShortDate } from "../../lib/format.ts";
import type { CreateExpenseForm, UpdateExpenseForm } from "../../lib/schemas.ts";
import { ExpenseForm } from "../forms/ExpenseForm.tsx";
import { ErrorMessage } from "../ui/ErrorMessage.tsx";
import { Modal } from "../ui/Modal.tsx";
import { Skeleton } from "../ui/Skeleton.tsx";
import { useCreateCategory } from "./AddExpense.tsx";
import { BackHeader, EmptyNote, Screen } from "./ScreenUi.tsx";
import { panel, mutedText } from "./screen-classes.ts";

const pill =
  "inline-flex min-h-11 items-center rounded-[22px] px-4 text-sm font-semibold transition active:scale-[0.97] disabled:opacity-50";

/** Payments found at the bank: each one is added to the household or ignored. */
export function BankReview({
  householdId,
  data,
}: {
  householdId: string;
  data: HouseholdData;
}) {
  const { t } = useTranslation("bank");
  const { t: tApp } = useTranslation("app");
  const { locale } = useFormat();
  const { transactionsQuery, lines, formatAmount, importMutation, ignore, isIgnoring } =
    useBankInbox(householdId);
  const newCategory = useCreateCategory(householdId);
  const [selected, setSelected] = useState<BankTransaction | null>(null);

  const handleSubmit = async (input: CreateExpenseForm | UpdateExpenseForm) => {
    if (!selected || !("householdId" in input)) {
      return;
    }
    await importMutation.mutateAsync({ transactionId: selected.id, input });
    setSelected(null);
  };

  return (
    <Screen>
      <BackHeader title={t("inboxTitle")} backTo={`/households/${householdId}/expenses`} />

      {transactionsQuery.isLoading && <Skeleton className="h-72 w-full" />}
      {transactionsQuery.isError && (
        <ErrorMessage
          message={getApiErrorMessage(transactionsQuery.error)}
          onRetry={() => void transactionsQuery.refetch()}
        />
      )}
      {transactionsQuery.isSuccess && lines.length === 0 && (
        <section className={panel}>
          <EmptyNote title={tApp("reviewDone")} description={tApp("reviewDoneHint")} />
        </section>
      )}
      {lines.length > 0 && (
        <>
          <p className="px-1 text-[15px] text-[#57504b]">{t("inboxHint")}</p>
          <ul className={`${panel} divide-y divide-[#efede7] px-4 py-1 desk:max-w-4xl desk:px-5`}>
            {lines.map((line) => (
              <li key={line.id} className="py-3.5 desk:grid desk:grid-cols-[minmax(0,1fr)_auto] desk:items-center desk:gap-x-6">
                <div className="flex items-baseline justify-between gap-3 text-stone-900 desk:col-start-1">
                  <p className="min-w-0 truncate font-semibold">{line.label}</p>
                  <p className="shrink-0 font-bold tabular-nums">{formatAmount(line)}</p>
                </div>
                <p className={`text-[13px] desk:col-start-1 ${mutedText}`}>
                  {formatShortDate(line.bookingDate, locale)} · {line.aspspName}
                </p>
                {line.possibleMatch && (
                  <p className="mt-1 text-[13px] font-medium text-[#8a4a05] desk:col-start-1">
                    {t("possibleMatch", {
                      description: line.possibleMatch.description,
                      date: formatShortDate(line.possibleMatch.date, locale),
                    })}
                  </p>
                )}
                <div className="mt-2.5 flex justify-end gap-2 desk:col-start-2 desk:row-span-3 desk:row-start-1 desk:mt-0">
                  <button
                    type="button"
                    className={`${pill} bg-[#efede7] text-stone-900`}
                    onClick={() => ignore(line)}
                    disabled={isIgnoring(line)}
                  >
                    {t("ignore")}
                  </button>
                  <button
                    type="button"
                    className={`${pill} bg-primary text-white`}
                    onClick={() => setSelected(line)}
                  >
                    {t("add")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <Link
        to={`/households/${householdId}/settings/bank`}
        className="mx-auto inline-flex min-h-11 items-center px-4 text-sm font-bold text-primary active:opacity-70 desk:mx-0 desk:self-start desk:px-1"
      >
        {t("manage")}
      </Link>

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
            householdId={householdId}
            categories={data.categories}
            tenants={data.activeTenants}
            isSolo={data.isSolo}
            prefill={{
              amount: selected.amount,
              description: selected.label,
              date: selected.bookingDate.slice(0, 10),
              paidByTenantId: selected.ownerTenantId,
            }}
            onSubmit={handleSubmit}
            onCreateCategory={newCategory.create}
            isPending={importMutation.isPending || newCategory.isPending}
          />
        </Modal>
      )}
    </Screen>
  );
}
