import type { BankConnection, BankInstitution } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark, RefreshCw, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { BankAccountsModal } from "../components/app/BankAccountsModal.tsx";
import { ConfirmModal } from "../components/ui/ConfirmModal.tsx";
import { ErrorMessage } from "../components/ui/ErrorMessage.tsx";
import { Modal } from "../components/ui/Modal.tsx";
import { ListSkeleton } from "../components/ui/Skeleton.tsx";
import { useDeploymentMode } from "../contexts/DeploymentModeContext.tsx";
import {
  deleteBankConnection,
  getApiErrorMessage,
  getBankConnections,
  getBankInstitutions,
  startBankConnection,
  syncBank,
} from "../lib/api.ts";
import { useHouseholdPermissions } from "../hooks/useHouseholdPermissions.ts";
import { bankAccountTitles } from "../lib/bank-accounts.ts";
import { formatDate } from "../lib/format.ts";
import { queryKeys } from "../lib/query-keys.ts";
import { showMutationError } from "../lib/toast.ts";
import { btnDangerText, btnPrimary, btnSecondary, card, inlineError } from "../lib/ui-classes.ts";

const COUNTRY = "FR";

function statusLabelKey(status: BankConnection["status"]): string {
  switch (status) {
    case "active":
      return "statusActive";
    case "expired":
      return "statusExpired";
    case "revoked":
      return "statusRevoked";
    default:
      return "statusError";
  }
}

export function BankSettingsPage() {
  const { id: householdId = "" } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation("bank");
  const { t: tCommon } = useTranslation("common");
  const { bankingEnabled } = useDeploymentMode();
  const { canUseBank } = useHouseholdPermissions(householdId);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<BankConnection | null>(null);
  const [accountsOf, setAccountsOf] = useState<string | null>(null);
  const locale = i18n.language;

  const enabled = bankingEnabled && Boolean(householdId) && canUseBank;

  const connectionsQuery = useQuery({
    queryKey: queryKeys.bankConnections(householdId),
    queryFn: () => getBankConnections(householdId),
    enabled,
  });

  // BankCallbackPage sends the user back with ?bank=connected|cancelled|failed, and with
  // &accounts=<connection> when the bank shared several accounts.
  const outcome = searchParams.get("bank");
  const accountsToChoose = searchParams.get("accounts");
  useEffect(() => {
    if (!outcome) {
      return;
    }
    if (outcome === "connected") {
      if (accountsToChoose) {
        setAccountsOf(accountsToChoose);
      } else {
        toast.success(t("connected"), { duration: 5000 });
      }
      void queryClient.invalidateQueries({ queryKey: ["bank", householdId] });
    } else if (outcome === "cancelled") {
      toast.info(t("cancelled"));
    } else {
      toast.error(t("failed"), { duration: 6000 });
    }
    const next = new URLSearchParams(searchParams);
    next.delete("bank");
    next.delete("accounts");
    setSearchParams(next, { replace: true });
  }, [outcome, accountsToChoose, householdId, queryClient, searchParams, setSearchParams, t]);

  const invalidateBank = () => {
    void queryClient.invalidateQueries({ queryKey: ["bank", householdId] });
  };

  const syncMutation = useMutation({
    mutationFn: () => syncBank(householdId),
    onSuccess: (result) => {
      toast.success(t("synced", { count: result.newTransactions }));
      invalidateBank();
    },
    onError: showMutationError,
  });

  const removeMutation = useMutation({
    mutationFn: (connectionId: string) => deleteBankConnection(householdId, connectionId),
    onSuccess: () => {
      toast.success(t("disconnected"));
      setPendingRemoval(null);
      invalidateBank();
    },
    onError: showMutationError,
  });

  if (!bankingEnabled) {
    return null;
  }

  if (!canUseBank) {
    return <p className="text-sm text-stone-600">{t("notAllowed")}</p>;
  }

  const connections = connectionsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <section className={`${card} space-y-3`}>
        <h2 className="text-base font-semibold text-stone-900">{t("title")}</h2>
        <p className="text-sm text-stone-600">{t("intro")}</p>
        <p className="text-xs text-stone-500">{t("privacyNote")}</p>
        <div className="flex flex-wrap items-center gap-4 pt-1">
          <button type="button" className={`${btnPrimary} gap-2`} onClick={() => setPickerOpen(true)}>
            <Landmark className="h-4 w-4" strokeWidth={2} aria-hidden />
            {t("connect")}
          </button>
          {connections.some((connection) => connection.status === "active") && (
            <button
              type="button"
              className={`${btnSecondary} gap-2`}
              disabled={syncMutation.isPending}
              onClick={() => syncMutation.mutate()}
            >
              <RefreshCw
                className={`h-4 w-4 ${syncMutation.isPending ? "animate-spin" : ""}`}
                strokeWidth={2}
                aria-hidden
              />
              {t("syncNow")}
            </button>
          )}
        </div>
      </section>

      {connectionsQuery.isLoading && <ListSkeleton rows={2} />}
      {connectionsQuery.isError && (
        <ErrorMessage
          message={getApiErrorMessage(connectionsQuery.error)}
          onRetry={() => connectionsQuery.refetch()}
        />
      )}
      {connectionsQuery.isSuccess && connections.length === 0 && (
        <p className="text-sm text-stone-600">{t("noConnection")}</p>
      )}

      {connections.length > 0 && (
        <ul className="space-y-3">
          {connections.map((connection) => {
            const active = connection.status === "active";
            const followed = connection.accounts.filter((account) => account.followed);
            const titles = bankAccountTitles(connection.accounts, (kind) => t(`accountKind.${kind}`));
            return (
              <li key={connection.id} className={`${card} space-y-2`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-stone-900">{connection.aspspName}</p>
                    <p className="text-sm text-stone-600">
                      {followed.length === connection.accounts.length
                        ? t("accounts", { count: followed.length })
                        : t("accountsFollowed", {
                            count: followed.length,
                            total: connection.accounts.length,
                          })}
                      {followed.length > 0 &&
                        ` · ${followed.map((account) => titles.get(account.id)).join(", ")}`}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      active ? "bg-positive/10 text-positive" : "bg-negative/10 text-negative"
                    }`}
                  >
                    {t(statusLabelKey(connection.status))}
                  </span>
                </div>
                <p className="text-xs text-stone-500">
                  {connection.lastSyncedAt
                    ? t("lastSync", { date: formatDate(connection.lastSyncedAt, locale) })
                    : t("neverSynced")}
                  {connection.validUntil &&
                    active &&
                    ` · ${t("validUntil", { date: formatDate(connection.validUntil, locale) })}`}
                </p>
                {active && connection.lastError && <p className={inlineError}>{t("syncError")}</p>}
                <div className="flex flex-wrap gap-4">
                  {active && connection.accounts.length > 1 && (
                    <button
                      type="button"
                      className={btnSecondary}
                      onClick={() => setAccountsOf(connection.id)}
                    >
                      {t("chooseAccounts")}
                    </button>
                  )}
                  {!active && (
                    <button type="button" className={btnSecondary} onClick={() => setPickerOpen(true)}>
                      {t("reconnect")}
                    </button>
                  )}
                  <button
                    type="button"
                    className={btnDangerText}
                    onClick={() => setPendingRemoval(connection)}
                  >
                    {t("disconnect")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <BankPickerModal
        householdId={householdId}
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
      />

      {accountsOf && (
        <BankAccountsModal
          householdId={householdId}
          connectionId={accountsOf}
          onClose={() => setAccountsOf(null)}
        />
      )}

      <ConfirmModal
        isOpen={pendingRemoval !== null}
        title={t("disconnectTitle", { bank: pendingRemoval?.aspspName ?? "" })}
        message={t("disconnectBody")}
        confirmLabel={t("disconnect")}
        cancelLabel={tCommon("cancel")}
        variant="danger"
        onConfirm={() => pendingRemoval && removeMutation.mutate(pendingRemoval.id)}
        onCancel={() => setPendingRemoval(null)}
        isLoading={removeMutation.isPending}
      />
    </div>
  );
}

function BankPickerModal({
  householdId,
  open,
  onClose,
}: {
  householdId: string;
  open: boolean;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation("bank");
  const [search, setSearch] = useState("");
  const [redirecting, setRedirecting] = useState<string | null>(null);

  const institutionsQuery = useQuery({
    queryKey: queryKeys.bankInstitutions(householdId, COUNTRY),
    queryFn: () => getBankInstitutions(householdId, COUNTRY),
    enabled: open,
    staleTime: 60 * 60 * 1000,
  });

  const filtered = useMemo(() => {
    const needle = search
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "");
    const items = institutionsQuery.data ?? [];
    if (!needle) {
      return items;
    }
    return items.filter((item) =>
      item.name
        .toLowerCase()
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .includes(needle),
    );
  }, [institutionsQuery.data, search]);

  const startMutation = useMutation({
    mutationFn: (institution: BankInstitution) =>
      startBankConnection(householdId, {
        aspspName: institution.name,
        country: institution.country,
        language: i18n.language.startsWith("en") ? "en" : "fr",
      }),
    onSuccess: (result) => {
      window.location.assign(result.url);
    },
    onError: (error) => {
      setRedirecting(null);
      showMutationError(error);
    },
  });

  const choose = (institution: BankInstitution) => {
    setRedirecting(institution.name);
    startMutation.mutate(institution);
  };

  return (
    <Modal title={t("chooseBank")} open={open} onClose={onClose} fullHeightMobile>
      <div className="space-y-4 p-4 app:p-0">
        <p className="text-sm text-stone-600">{t("connectHint")}</p>
        <label className="relative block">
          <span className="sr-only">{t("searchBank")}</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("searchBank")}
            className="min-h-11 w-full rounded-lg border border-border bg-surface py-2 pl-9 pr-3 text-base md:text-sm"
            autoFocus
          />
        </label>
        {institutionsQuery.isLoading && <ListSkeleton rows={4} />}
        {institutionsQuery.isError && (
          <ErrorMessage
            message={getApiErrorMessage(institutionsQuery.error)}
            onRetry={() => institutionsQuery.refetch()}
          />
        )}
        {institutionsQuery.isSuccess && filtered.length === 0 && (
          <p className="text-sm text-stone-600">{t("noBankFound")}</p>
        )}
        {redirecting && (
          <p className="text-sm font-medium text-primary" role="status">
            {t("redirecting")}
          </p>
        )}
        <ul className="max-h-[50vh] divide-y divide-stone-100 overflow-y-auto">
          {filtered.map((institution) => (
            <li key={`${institution.country}-${institution.name}`}>
              <button
                type="button"
                disabled={redirecting !== null}
                onClick={() => choose(institution)}
                className="flex min-h-12 w-full items-center gap-3 px-1 py-2 text-left text-sm text-stone-800 transition hover:bg-stone-50 disabled:opacity-50"
              >
                {institution.logo ? (
                  <img
                    src={`${institution.logo.replace(/\/$/, "")}/-/resize/64x/`}
                    alt=""
                    className="h-8 w-8 shrink-0 rounded object-contain"
                    loading="lazy"
                  />
                ) : (
                  <Landmark className="h-8 w-8 shrink-0 p-1.5 text-stone-400" aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate">{institution.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
