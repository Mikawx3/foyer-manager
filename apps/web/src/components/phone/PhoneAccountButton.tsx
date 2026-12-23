import { useMutation, useQueryClient } from "@tanstack/react-query";
import { House, KeyRound, LogOut, MonitorX, Settings, Shield, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useDeploymentMode } from "../../contexts/DeploymentModeContext.tsx";
import type { HouseholdData } from "../../hooks/useHouseholdData.ts";
import { useLocalizePath } from "../../hooks/usePublicLocale.ts";
import { signOutEverywhere } from "../../lib/api.ts";
import { signOutActiveSession } from "../../lib/auth-storage.ts";
import { showMutationError, showMutationSuccess } from "../../lib/toast.ts";
import { ConfirmModal } from "../ui/ConfirmModal.tsx";
import { LanguageSwitcher } from "../ui/LanguageSwitcher.tsx";
import { Modal } from "../ui/Modal.tsx";
import { useKeepAccess } from "./KeepAccess.tsx";
import { PhoneAvatar, PhoneIconCircle } from "./PhoneUi.tsx";
import { phoneMuted } from "./phone-classes.ts";

function MenuItem({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-1 text-left font-semibold text-stone-900 active:bg-stone-100"
      >
        <PhoneIconCircle>
          <Icon className="h-5 w-5" strokeWidth={2} />
        </PhoneIconCircle>
        {label}
      </button>
    </li>
  );
}

/** Round button of the home screen: who is looking, the settings, the language, signing out. */
export function PhoneAccountButton({
  householdId,
  data,
}: {
  householdId: string;
  data: HouseholdData;
}) {
  const { t } = useTranslation("nav");
  const { t: tAuth } = useTranslation("auth");
  const { t: tCommon } = useTranslation("common");
  const { t: tPhone } = useTranslation("phone");
  const navigate = useNavigate();
  const localize = useLocalizePath();
  const queryClient = useQueryClient();
  const { isCloudMode } = useDeploymentMode();
  const keepAccess = useKeepAccess();
  const [open, setOpen] = useState(false);
  const [confirmEverywhere, setConfirmEverywhere] = useState(false);
  const { isGuest, household, tenantNameById, selfTenantId, canEdit } = data;
  const selfName = selfTenantId ? tenantNameById.get(selfTenantId) : undefined;

  const go = (path: string) => {
    setOpen(false);
    navigate(path);
  };

  const signOut = () => {
    signOutActiveSession(isGuest);
    void queryClient.clear();
    setOpen(false);
    navigate(localize("/"), { replace: true });
  };

  const everywhereMutation = useMutation({
    mutationFn: signOutEverywhere,
    onSuccess: () => {
      setConfirmEverywhere(false);
      showMutationSuccess(t("signedOutEverywhere"));
      signOut();
    },
    onError: showMutationError,
  });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={t("accountMenu")}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface text-base font-bold text-stone-900 transition active:scale-95"
      >
        {selfName ? (
          <span aria-hidden>{selfName.charAt(0).toUpperCase()}</span>
        ) : (
          <Settings className="h-5 w-5" strokeWidth={2} aria-hidden />
        )}
      </button>
      <Modal title={tPhone("account")} open={open} onClose={() => setOpen(false)}>
        <div className="space-y-4">
          {selfName && (
            <div className="flex items-center gap-3 px-1">
              <PhoneAvatar name={selfName} />
              <div className="min-w-0">
                <p className="truncate font-bold text-stone-900">{selfName}</p>
                <p className={`truncate text-sm ${phoneMuted}`}>{household?.name}</p>
              </div>
            </div>
          )}
          <ul>
            {isGuest && (
              <MenuItem
                icon={KeyRound}
                label={tAuth("keepAccessLink")}
                onClick={() => {
                  setOpen(false);
                  keepAccess.open();
                }}
              />
            )}
            <MenuItem
              icon={Settings}
              label={canEdit ? tPhone("householdSettings") : t("members")}
              onClick={() => go(`/households/${householdId}/settings`)}
            />
            <MenuItem icon={House} label={t("allHouseholds")} onClick={() => go("/households")} />
            <MenuItem icon={Shield} label={t("privacy")} onClick={() => go(localize("/privacy"))} />
            {isCloudMode && <MenuItem icon={LogOut} label={t("signOut")} onClick={signOut} />}
            {isCloudMode && !isGuest && (
              <MenuItem
                icon={MonitorX}
                label={t("signOutEverywhere")}
                onClick={() => {
                  setOpen(false);
                  setConfirmEverywhere(true);
                }}
              />
            )}
          </ul>
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="font-semibold text-stone-900">{tPhone("language")}</span>
            <LanguageSwitcher compact />
          </div>
        </div>
      </Modal>
      <ConfirmModal
        isOpen={confirmEverywhere}
        title={t("signOutEverywhereTitle")}
        message={t("signOutEverywhereBody")}
        confirmLabel={t("signOutEverywhere")}
        cancelLabel={tCommon("cancel")}
        variant="warning"
        onConfirm={() => everywhereMutation.mutate()}
        onCancel={() => setConfirmEverywhere(false)}
        isLoading={everywhereMutation.isPending}
      />
    </>
  );
}
