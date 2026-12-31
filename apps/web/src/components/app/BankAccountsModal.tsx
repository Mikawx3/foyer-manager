import type { BankAccountPreview } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useFormat } from "../../hooks/useFormat.ts";
import { followBankAccounts, getApiErrorMessage, getBankAccounts } from "../../lib/api.ts";
import { bankAccountTitles, countToReview, sharedPayments } from "../../lib/bank-accounts.ts";
import { formatBankAmount, formatShortDate } from "../../lib/format.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import { showMutationError } from "../../lib/toast.ts";
import { ErrorMessage } from "../ui/ErrorMessage.tsx";
import { Modal } from "../ui/Modal.tsx";
import { Skeleton } from "../ui/Skeleton.tsx";
import { mainButton, mutedText } from "./screen-classes.ts";

const SHORT_LIST = 3;

interface BankAccountsModalProps {
  householdId: string;
  connectionId: string;
  onClose: () => void;
}

/** Which accounts of a bank to follow, with the payments each one brings. */
export function BankAccountsModal({ householdId, connectionId, onClose }: BankAccountsModalProps) {
  const { t } = useTranslation("bank");
  const accountsQuery = useQuery({
    queryKey: queryKeys.bankAccounts(householdId, connectionId),
    queryFn: () => getBankAccounts(householdId, connectionId),
  });

  return (
    <Modal title={t("chooseAccounts")} open onClose={onClose} fullHeightMobile>
      {accountsQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      )}
      {accountsQuery.isError && (
        <ErrorMessage
          message={getApiErrorMessage(accountsQuery.error)}
          onRetry={() => void accountsQuery.refetch()}
        />
      )}
      {accountsQuery.isSuccess && (
        <AccountChoice
          householdId={householdId}
          connectionId={connectionId}
          accounts={accountsQuery.data}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function AccountChoice({
  householdId,
  connectionId,
  accounts,
  onClose,
}: BankAccountsModalProps & { accounts: BankAccountPreview[] }) {
  const { t } = useTranslation("bank");
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(accounts.filter((account) => account.followed).map((account) => account.id)),
  );
  const titles = bankAccountTitles(accounts, (kind) => t(`accountKind.${kind}`));

  const saveMutation = useMutation({
    mutationFn: () => followBankAccounts(householdId, connectionId, { accountIds: [...selected] }),
    onSuccess: () => {
      toast.success(t("accountsSaved"), { duration: 5000 });
      void queryClient.invalidateQueries({ queryKey: ["bank", householdId] });
      onClose();
    },
    onError: (error) => {
      if (isAxiosError(error) && error.response?.status === 409) {
        toast.error(t("accountsFailed"), { duration: 6000 });
        return;
      }
      showMutationError(error);
    },
  });

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });

  /** Often the holder name, the same everywhere: then it does not help to choose. */
  const showNames = new Set(accounts.map((account) => account.name)).size > 1;
  // The payments of an account not followed yet are unknown until it is saved.
  const partial = accounts.some((account) => selected.has(account.id) && !account.followed);
  let summary = t("toReviewCount", { count: countToReview(accounts, selected) });
  if (selected.size === 0) {
    summary = t("chooseOneAccount");
  } else if (partial) {
    summary = t("toReviewLater");
  }

  return (
    <>
      <p className="text-[15px] text-[#57504b]">{t("chooseAccountsHint")}</p>
      <ul className="mt-4 space-y-3">
        {accounts.map((account) => {
          const shared = sharedPayments(account, accounts);
          return (
            <AccountCard
              key={account.id}
              account={account}
              title={titles.get(account.id) ?? ""}
              showName={showNames}
              sharedNote={
                shared &&
                t("sharedPayments", {
                  count: shared.count,
                  account: titles.get(shared.accountId) ?? "",
                })
              }
              isSelected={selected.has(account.id)}
              onToggle={() => toggle(account.id)}
            />
          );
        })}
      </ul>
      <div className="sticky bottom-[-1.5rem] -mx-5 -mb-6 mt-4 bg-surface px-5 pt-3 pb-6">
        <p className="mb-3 text-center text-[15px] font-semibold text-stone-900" aria-live="polite">
          {summary}
        </p>
        <button
          type="button"
          className={mainButton}
          disabled={selected.size === 0 || saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
        >
          {t(saveMutation.isPending ? "accountsSaving" : "accountsSave")}
        </button>
      </div>
    </>
  );
}

function AccountCard({
  account,
  title,
  showName,
  sharedNote,
  isSelected,
  onToggle,
}: {
  account: BankAccountPreview;
  title: string;
  showName: boolean;
  sharedNote: string | null;
  isSelected: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation("bank");
  const { locale } = useFormat();
  const [isExpanded, setIsExpanded] = useState(false);
  const lines = isExpanded ? account.lines : account.lines.slice(0, SHORT_LIST);
  const hiddenCount = account.lines.length - lines.length;
  const subtitle = [
    showName && account.name !== title ? account.name : null,
    account.followed ? t("paymentCount", { count: account.lines.length }) : null,
  ].filter(Boolean);

  return (
    <li className="rounded-3xl bg-[#f5f4f0] px-4 py-2">
      <button
        type="button"
        role="switch"
        aria-checked={isSelected}
        onClick={onToggle}
        className="flex min-h-14 w-full items-center gap-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold text-stone-900">{title}</span>
          {subtitle.length > 0 && (
            <span className={`block truncate text-[13px] ${mutedText}`}>{subtitle.join(" · ")}</span>
          )}
        </span>
        <span
          aria-hidden
          className={`relative h-8 w-13 shrink-0 rounded-full transition-colors ${
            isSelected ? "bg-primary" : "bg-[#cfcac1]"
          }`}
        >
          <span
            className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white transition-transform ${
              isSelected ? "translate-x-5" : ""
            }`}
          />
        </span>
      </button>

      {!account.followed && (
        <p className={`pb-2 text-[13px] ${mutedText}`}>
          {t(isSelected ? "accountWillFetch" : "accountNotFollowed")}
        </p>
      )}
      {account.followed && !isSelected && (
        <p className="pb-2 text-[13px] font-medium text-[#8a4a05]">{t("accountWillStop")}</p>
      )}
      {sharedNote && <p className={`pb-2 text-[13px] ${mutedText}`}>{sharedNote}</p>}

      {lines.length > 0 && (
        <ul
          className={`divide-y divide-[#e8e6df] border-t border-[#e8e6df] ${isSelected ? "" : "opacity-50"}`}
        >
          {lines.map((line) => (
            <li key={line.id} className="flex items-baseline justify-between gap-3 py-2.5 text-stone-900">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-medium">{line.label}</span>
                <span className={`block text-[13px] ${mutedText}`}>
                  {formatShortDate(line.bookingDate, locale)}
                  {line.handled && ` · ${t("alreadyHandled")}`}
                </span>
              </span>
              <span className="shrink-0 text-[15px] font-semibold tabular-nums">
                {formatBankAmount(line, locale)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {(hiddenCount > 0 || isExpanded) && (
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="inline-flex min-h-11 items-center text-sm font-bold text-primary hover:text-primary-hover active:opacity-70"
        >
          {isExpanded ? t("showLess") : t("showMore", { count: hiddenCount })}
        </button>
      )}
    </li>
  );
}
