import { Home, LogOut, MonitorX, Shield, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDeploymentMode } from "../../contexts/DeploymentModeContext.tsx";
import { useLocalizePath } from "../../hooks/usePublicLocale.ts";
import { CloudOnly } from "../deployment/CloudOnly.tsx";
import { getMe, signOutEverywhere } from "../../lib/api.ts";
import { getToken, signOutActiveSession } from "../../lib/auth-storage.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import { showMutationError, showMutationSuccess } from "../../lib/toast.ts";
import { ConfirmModal } from "../ui/ConfirmModal.tsx";

export function UserMenu() {
  const { t } = useTranslation("nav");
  const navigate = useNavigate();
  const localize = useLocalizePath();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirmEverywhere, setConfirmEverywhere] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { isCloudMode } = useDeploymentMode();
  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: getMe,
    enabled: isCloudMode && getToken() !== null,
  });
  const isGuest = meQuery.data?.isGuest === true;

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  const handleSignOut = () => {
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
      handleSignOut();
    },
    onError: showMutationError,
  });

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-bg text-stone-600 transition hover:border-primary/30 hover:text-primary"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t("accountMenu")}
      >
        <User className="h-4 w-4" strokeWidth={2} />
      </button>
      {open && (
        <div
          className="absolute right-0 z-50 mt-2 w-60 rounded-xl border border-border bg-surface py-1 shadow-lg"
          role="menu"
        >
          <CloudOnly>
            <Link
              to="/households"
              role="menuitem"
              className="flex items-center gap-2 px-3 py-2 text-sm text-stone-700 hover:bg-stone-50"
              onClick={() => setOpen(false)}
            >
              <Home className="h-4 w-4 shrink-0" strokeWidth={2} />
              {t("allHouseholds")}
            </Link>
          </CloudOnly>
          <Link
            to={localize("/privacy")}
            role="menuitem"
            className="flex items-center gap-2 px-3 py-2 text-sm text-stone-700 hover:bg-stone-50"
            onClick={() => setOpen(false)}
          >
            <Shield className="h-4 w-4 shrink-0" strokeWidth={2} />
            {t("privacy")}
          </Link>
          <CloudOnly>
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-stone-700 hover:bg-stone-50"
              onClick={handleSignOut}
            >
              <LogOut className="h-4 w-4 shrink-0" strokeWidth={2} />
              {t("signOut")}
            </button>
            {meQuery.isSuccess && !isGuest && (
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-stone-700 hover:bg-stone-50"
                onClick={() => {
                  setOpen(false);
                  setConfirmEverywhere(true);
                }}
              >
                <MonitorX className="h-4 w-4 shrink-0" strokeWidth={2} />
                {t("signOutEverywhere")}
              </button>
            )}
          </CloudOnly>
        </div>
      )}
      <ConfirmModal
        isOpen={confirmEverywhere}
        title={t("signOutEverywhereTitle")}
        message={t("signOutEverywhereBody")}
        confirmLabel={t("signOutEverywhere")}
        variant="warning"
        onConfirm={() => everywhereMutation.mutate()}
        onCancel={() => setConfirmEverywhere(false)}
        isLoading={everywhereMutation.isPending}
      />
    </div>
  );
}
