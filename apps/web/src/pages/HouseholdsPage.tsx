import { useQuery } from "@tanstack/react-query";
import type { Household } from "@foyer/types";
import { Home, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate } from "react-router-dom";
import { DeleteHouseholdModal } from "../components/settings/DeleteHouseholdModal.tsx";
import { ErrorMessage } from "../components/ui/ErrorMessage.tsx";
import { ListSkeleton } from "../components/ui/Skeleton.tsx";
import { useDeploymentMode } from "../contexts/DeploymentModeContext.tsx";
import { useFormat } from "../hooks/useFormat.ts";
import { getApiErrorMessage, getHouseholds, getMe } from "../lib/api.ts";
import { householdPermissions } from "../lib/household-permissions.ts";
import { queryKeys } from "../lib/query-keys.ts";
import {
  btnPrimary,
  card,
  cardInteractive,
  iconBtn,
  pageSubtitle,
  pageTitle,
} from "../lib/ui-classes.ts";

export function HouseholdsPage() {
  const { t } = useTranslation("households");
  const { t: tCommon } = useTranslation("common");
  const { formatDate } = useFormat();
  const { isLocalMode, isLoading: isConfigLoading } = useDeploymentMode();
  const [householdToDelete, setHouseholdToDelete] = useState<Household | null>(null);

  const householdsQuery = useQuery({
    queryKey: queryKeys.households,
    queryFn: getHouseholds,
    enabled: !isConfigLoading,
  });

  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: getMe,
    enabled: !isConfigLoading && !isLocalMode,
  });

  if (isConfigLoading || householdsQuery.isLoading || (!isLocalMode && meQuery.isLoading)) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className={pageTitle}>{t("title")}</h1>
          <p className={pageSubtitle}>{t("subtitleList")}</p>
        </div>
        <ListSkeleton rows={4} />
      </div>
    );
  }

  if (householdsQuery.isError) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className={pageTitle}>{t("title")}</h1>
          <p className={pageSubtitle}>{t("subtitleList")}</p>
        </div>
        <ErrorMessage
          message={getApiErrorMessage(householdsQuery.error)}
          onRetry={() => householdsQuery.refetch()}
        />
      </div>
    );
  }

  const households = householdsQuery.data ?? [];
  const isGuest = meQuery.data?.isGuest === true;

  if (!isConfigLoading && householdsQuery.isSuccess && isLocalMode) {
    if (households.length === 0) {
      return <Navigate to="/households/new" replace />;
    }
    if (households.length === 1) {
      const onlyHousehold = households[0];
      if (onlyHousehold) {
        return <Navigate to={`/households/${onlyHousehold.id}/dashboard`} replace />;
      }
    }
  }

  if (households.length === 0) {
    return (
      <div className="flex min-h-[calc(100dvh-10rem)] flex-col items-center justify-center px-4 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Home className="h-8 w-8" strokeWidth={1.5} aria-hidden />
        </div>
        <h1 className="mt-8 text-2xl font-semibold tracking-tight text-stone-900">
          {t("setupTitle")}
        </h1>
        <p className="mt-3 max-w-md text-sm text-stone-600">{t("setupDescription")}</p>
        <Link to="/households/new" className={`${btnPrimary} mt-8`}>
          {tCommon("newHousehold")}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className={pageTitle}>{t("title")}</h1>
          <p className={pageSubtitle}>{t("subtitleSelect")}</p>
        </div>
        {!isGuest && (
          <Link to="/households/new" className={`${btnPrimary} w-full sm:w-auto`}>
            {tCommon("newHousehold")}
          </Link>
        )}
      </div>

      <ul className="space-y-3">
        {households.map((household) => (
          <li key={household.id} className={`${card} flex items-center gap-2`}>
            <Link
              to={`/households/${household.id}/dashboard`}
              className={`${cardInteractive} -m-1 min-w-0 flex-1 p-1`}
            >
              <p className="font-semibold tracking-tight break-words text-stone-900">
                {household.name}
              </p>
              <p className="mt-1 text-sm capitalize text-stone-600">
                {tCommon("householdType", { type: tCommon(household.type) })}
              </p>
              <p className="mt-1 text-sm text-stone-500">
                {tCommon("created", { date: formatDate(household.createdAt) })}
              </p>
            </Link>
            {householdPermissions(!isLocalMode, meQuery.data, household.id).canManage && (
              <button
                type="button"
                className={`${iconBtn} shrink-0 hover:text-negative active:text-negative`}
                aria-label={tCommon("deleteItem", { name: household.name })}
                title={tCommon("deleteItem", { name: household.name })}
                onClick={() => setHouseholdToDelete(household)}
              >
                <Trash2 className="h-4 w-4" strokeWidth={2} aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>

      {/* A household without members only opens its setup steps, never its settings. */}
      {householdToDelete && (
        <DeleteHouseholdModal
          isOpen
          householdId={householdToDelete.id}
          householdName={householdToDelete.name}
          onClose={() => setHouseholdToDelete(null)}
        />
      )}
    </div>
  );
}
