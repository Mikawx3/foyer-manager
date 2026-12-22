import { useTranslation } from "react-i18next";
import { Navigate, NavLink, Outlet, useLocation, useParams } from "react-router-dom";
import { useDeploymentMode } from "../../contexts/DeploymentModeContext.tsx";
import { useHouseholdPermissions } from "../../hooks/useHouseholdPermissions.ts";
import { pageTitle } from "../../lib/ui-classes.ts";

const settingsSubNavClass = ({ isActive }: { isActive: boolean }) =>
  `shrink-0 border-b-2 px-1 pb-3 text-sm font-medium transition active:opacity-70 ${
    isActive
      ? "border-primary text-primary"
      : "border-transparent text-stone-600 hover:border-stone-300 hover:text-stone-900"
  }`;

export function SettingsLayout() {
  const { t } = useTranslation("settings");
  const { t: tNav } = useTranslation("nav");
  const { id = "" } = useParams<{ id: string }>();
  const basePath = `/households/${id}/settings`;
  const membersPath = `${basePath}/members`;
  const { pathname } = useLocation();
  const { bankingEnabled } = useDeploymentMode();
  const { canEdit, canUseBank } = useHouseholdPermissions(id);

  // An invited guest can see who is in the household, and change nothing.
  if (!canEdit && pathname.replace(/\/$/, "") !== membersPath) {
    return <Navigate to={membersPath} replace />;
  }

  return (
    <div className="space-y-6">
      <h1 className={pageTitle}>{t("title")}</h1>
      <nav
        className="-mb-px flex gap-6 overflow-x-auto border-b border-border [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label={tNav("settingsSections")}
      >
        {canEdit && (
          <NavLink to={basePath} end className={settingsSubNavClass}>
            {tNav("general")}
          </NavLink>
        )}
        <NavLink to={membersPath} className={settingsSubNavClass}>
          {canEdit ? tNav("manageMembers") : tNav("members")}
        </NavLink>
        {canEdit && (
          <NavLink to={`${basePath}/categories`} className={settingsSubNavClass}>
            {tNav("categories")}
          </NavLink>
        )}
        {bankingEnabled && canUseBank && (
          <NavLink to={`${basePath}/bank`} className={settingsSubNavClass}>
            {tNav("bank")}
          </NavLink>
        )}
      </nav>
      <Outlet />
    </div>
  );
}
