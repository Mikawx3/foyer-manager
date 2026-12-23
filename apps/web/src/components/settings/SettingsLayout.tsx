import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, NavLink, Outlet, useLocation, useParams } from "react-router-dom";
import { useDeploymentMode } from "../../contexts/DeploymentModeContext.tsx";
import { useHouseholdPermissions } from "../../hooks/useHouseholdPermissions.ts";
import { useIsDesktop } from "../../hooks/useIsDesktop.ts";
import { pageTitle } from "../../lib/ui-classes.ts";
import { PhoneBackHeader, PhoneHeader, PhoneScreen } from "../phone/PhoneUi.tsx";

const phoneSubNavClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 shrink-0 items-center rounded-full px-3.5 text-sm font-semibold transition active:scale-[0.97] ${
    isActive ? "bg-stone-900 text-white" : "bg-surface text-stone-900"
  }`;

const desktopSubNavClass = ({ isActive }: { isActive: boolean }) =>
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
  const isDesktop = useIsDesktop();
  const sectionsRef = useRef<HTMLElement>(null);
  const settingsSubNavClass = isDesktop ? desktopSubNavClass : phoneSubNavClass;

  // On a phone the sections do not all fit: bring the open one into view.
  useEffect(() => {
    sectionsRef.current
      ?.querySelector("[aria-current=page]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  // An invited guest can see who is in the household, and change nothing.
  if (!canEdit && pathname.replace(/\/$/, "") !== membersPath) {
    return <Navigate to={membersPath} replace />;
  }

  // For a guest this is one of the tabs of the bottom bar, with nothing else to choose from.
  if (!canEdit && !isDesktop) {
    return (
      <PhoneScreen>
        <PhoneHeader title={tNav("members")} />
        <Outlet />
      </PhoneScreen>
    );
  }

  return (
    <div className="space-y-6 phone:space-y-3.5">
      {isDesktop ? (
        <h1 className={pageTitle}>{t("title")}</h1>
      ) : (
        <PhoneBackHeader title={t("title")} backTo={`/households/${id}/dashboard`} />
      )}
      <nav
        ref={sectionsRef}
        className="-mb-px flex gap-6 overflow-x-auto border-b border-border phone:-mx-5 phone:mb-4 phone:gap-1.5 phone:border-0 phone:px-5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label={tNav("settingsSections")}
      >
        {canEdit && (
          <NavLink to={basePath} end className={settingsSubNavClass}>
            {tNav("general")}
          </NavLink>
        )}
        <NavLink to={membersPath} className={settingsSubNavClass}>
          {canEdit && isDesktop ? tNav("manageMembers") : tNav("members")}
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
