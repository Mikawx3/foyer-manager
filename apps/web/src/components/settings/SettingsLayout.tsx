import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, NavLink, Outlet, useLocation, useParams } from "react-router-dom";
import { useDeploymentMode } from "../../contexts/DeploymentModeContext.tsx";
import { useHouseholdPermissions } from "../../hooks/useHouseholdPermissions.ts";
import { useIsDesktop } from "../../hooks/useIsDesktop.ts";
import { BackHeader, ScreenHeader, Screen } from "../app/ScreenUi.tsx";

const sectionClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 shrink-0 items-center rounded-full px-3.5 text-sm font-semibold transition active:scale-[0.97] desk:px-5 ${
    isActive ? "bg-stone-900 text-white" : "bg-surface text-stone-900 hover:bg-[#efede7]"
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

  // For a guest this is one of the tabs, with nothing else to choose from.
  if (!canEdit) {
    return (
      <Screen>
        <ScreenHeader title={tNav("members")} />
        <div className="desk:max-w-4xl">
          <Outlet />
        </div>
      </Screen>
    );
  }

  return (
    <Screen>
      {isDesktop ? (
        <ScreenHeader title={t("title")} />
      ) : (
        <BackHeader title={t("title")} backTo={`/households/${id}/dashboard`} />
      )}
      <nav
        ref={sectionsRef}
        className="flex gap-1.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] phone:-mx-5 phone:px-5 [&::-webkit-scrollbar]:hidden"
        aria-label={tNav("settingsSections")}
      >
        <NavLink to={basePath} end className={sectionClass}>
          {tNav("general")}
        </NavLink>
        <NavLink to={membersPath} className={sectionClass}>
          {tNav("members")}
        </NavLink>
        <NavLink to={`${basePath}/categories`} className={sectionClass}>
          {tNav("categories")}
        </NavLink>
        {bankingEnabled && canUseBank && (
          <NavLink to={`${basePath}/bank`} className={sectionClass}>
            {tNav("bank")}
          </NavLink>
        )}
      </nav>
      <div className="desk:max-w-4xl">
        <Outlet />
      </div>
    </Screen>
  );
}
