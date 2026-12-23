import { useQuery } from "@tanstack/react-query";
import { LayoutDashboard, LogOut, Receipt, Scale, Settings, Home, TrendingUp } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { CloudOnly } from "../deployment/CloudOnly.tsx";
import { useDeploymentMode } from "../../contexts/DeploymentModeContext.tsx";
import { useHouseholdPermissions } from "../../hooks/useHouseholdPermissions.ts";
import { useIsDesktop } from "../../hooks/useIsDesktop.ts";
import { useSwipeTabs } from "../../hooks/useSwipeTabs.ts";
import { getApiErrorMessage, getHousehold, getMe, getTenants } from "../../lib/api.ts";
import { signOutActiveSession } from "../../lib/auth-storage.ts";
import {
  calendarDayKey,
  dismissGuestPrompt,
  GUEST_FIRST_EXPENSE_EVENT,
  isGuestPromptDismissed,
  recordGuestVisit,
  shouldPromptGuestAccount,
} from "../../lib/guest-account-prompt.ts";
import { readGuestMemberSession } from "../../lib/guest-member.ts";
import { activePhoneTab, phoneTabPath, phoneTabs } from "../../lib/phone-tabs.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import { householdNavLinkClass } from "../../lib/ui-classes.ts";
import { AddExpenseProvider } from "../phone/AddExpense.tsx";
import { KeepAccessContext } from "../phone/KeepAccess.tsx";
import { PhoneTabBar } from "../phone/PhoneTabBar.tsx";
import { ErrorMessage } from "../ui/ErrorMessage.tsx";
import { Skeleton } from "../ui/Skeleton.tsx";
import { GuestKeepAccess } from "../tenants/GuestKeepAccess.tsx";

const navItems = [
  { to: "dashboard", labelKey: "dashboard", icon: LayoutDashboard, end: true },
  { to: "expenses", labelKey: "expenses", icon: Receipt, end: false },
  { to: "income", labelKey: "income", icon: TrendingUp, end: false },
  { to: "balances", labelKey: "balances", icon: Scale, end: false },
] as const;

export function HouseholdLayout() {
  const { t } = useTranslation("nav");
  const { t: tAuth } = useTranslation("auth");
  const { t: tCommon } = useTranslation("common");
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();
  const phoneContentRef = useRef<HTMLElement>(null);
  const { isCloudMode, googleClientId } = useDeploymentMode();
  const { canEdit } = useHouseholdPermissions(id);
  const visibleNavItems = canEdit ? navItems : navItems.filter((item) => item.to !== "income");
  const [visitCount, setVisitCount] = useState(0);
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [firstExpenseJustSaved, setFirstExpenseJustSaved] = useState(false);
  const [keepAccessOpen, setKeepAccessOpen] = useState(false);
  const keepAccess = useMemo(() => ({ open: () => setKeepAccessOpen(true) }), []);

  const tabs = phoneTabs(canEdit);
  useSwipeTabs(phoneContentRef, {
    paths: tabs.map((tab) => phoneTabPath(id, tab)),
    index: activePhoneTab(pathname, id, tabs),
    enabled: !isDesktop,
  });

  const householdQuery = useQuery({
    queryKey: queryKeys.household(id),
    queryFn: () => getHousehold(id),
    enabled: Boolean(id),
  });

  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: getMe,
    enabled: isCloudMode,
  });
  const guestSession = meQuery.data?.isGuest === true ? readGuestMemberSession(id) : null;
  const identityQuery = useQuery({
    queryKey: queryKeys.tenants(id),
    queryFn: () => getTenants(id),
    enabled: isCloudMode && Boolean(id),
  });
  const viewingName = guestSession
    ? identityQuery.data?.find((tenant) => tenant.id === guestSession.tenantId)?.name
    : identityQuery.data?.find((tenant) => tenant.isCurrentUser)?.name;
  const isGuest = meQuery.data?.isGuest === true;
  const selfTenantId =
    guestSession?.tenantId ??
    identityQuery.data?.find((tenant) => tenant.isCurrentUser)?.id;
  const showKeepAccess =
    keepAccessOpen ||
    shouldPromptGuestAccount({
      isGuest,
      dismissed: promptDismissed,
      visitCount,
      firstExpenseJustSaved,
    });

  useEffect(() => {
    if (!isGuest) {
      return;
    }
    setPromptDismissed(isGuestPromptDismissed());
    setVisitCount(recordGuestVisit(calendarDayKey(new Date())));
  }, [isGuest]);

  useEffect(() => {
    if (!isGuest) {
      return;
    }
    const onFirstExpense = () => setFirstExpenseJustSaved(true);
    window.addEventListener(GUEST_FIRST_EXPENSE_EVENT, onFirstExpense);
    return () => window.removeEventListener(GUEST_FIRST_EXPENSE_EVENT, onFirstExpense);
  }, [isGuest]);

  const closeKeepAccess = () => {
    dismissGuestPrompt();
    setPromptDismissed(true);
    setFirstExpenseJustSaved(false);
    setKeepAccessOpen(false);
  };

  const handleSignOut = () => {
    signOutActiveSession(isGuest);
    navigate("/login", { replace: true });
  };

  const keepAccessSheet = isGuest && (
    <GuestKeepAccess
      open={showKeepAccess}
      onClose={closeKeepAccess}
      householdId={id}
      tenantId={selfTenantId}
      googleClientId={googleClientId}
    />
  );

  if (!isDesktop) {
    return (
      <KeepAccessContext.Provider value={keepAccess}>
        <AddExpenseProvider householdId={id}>
          <main ref={phoneContentRef} className="mx-auto min-h-[70dvh] max-w-lg touch-pan-y touch-pinch-zoom pb-32">
            <Outlet />
          </main>
          <PhoneTabBar householdId={id} tabs={tabs} />
        </AddExpenseProvider>
        {keepAccessSheet}
      </KeepAccessContext.Provider>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
        <aside className="hidden w-72 shrink-0 flex-col border-r border-border bg-surface py-6 pl-6 pr-8 pb-6 lg:sticky lg:top-8 lg:flex lg:max-h-[calc(100dvh-7rem)] lg:self-start">
          {householdQuery.isLoading && <Skeleton className="mb-4 h-8 w-full" />}
          {householdQuery.isError && (
            <ErrorMessage
              message={getApiErrorMessage(householdQuery.error)}
              onRetry={() => householdQuery.refetch()}
            />
          )}
          {householdQuery.data && (
            <div className="mb-5 border-b border-border pb-4">
              {viewingName && (
                <p className="text-sm font-semibold tracking-tight text-stone-900">{viewingName}</p>
              )}
              <p
                className={`text-xs font-medium uppercase tracking-wide text-stone-500 ${
                  viewingName ? "mt-2" : ""
                }`}
              >
                {tCommon("household")}
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight text-stone-900">
                {householdQuery.data.name}
              </h2>
            </div>
          )}
          <nav className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-col gap-1.5">
              {visibleNavItems.map(({ to, labelKey, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={`/households/${id}/${to}`}
                  className={householdNavLinkClass}
                  end={end}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
                  {t(labelKey)}
                </NavLink>
              ))}
            </div>
            <div className="mt-auto space-y-4 border-t border-border pt-4">
              <CloudOnly>
                <NavLink
                  to="/households"
                  className={householdNavLinkClass}
                  end
                >
                  <Home className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
                  {t("allHouseholds")}
                </NavLink>
              </CloudOnly>
              <NavLink
                to={`/households/${id}/settings`}
                className={householdNavLinkClass}
                end={false}
              >
                <Settings className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
                {t("settings")}
              </NavLink>

              <CloudOnly>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 active:bg-stone-200 active:opacity-80"
                >
                  <LogOut className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
                  {t("signOut")}
                </button>
              </CloudOnly>
            </div>
          </nav>
        </aside>
        <main className="min-w-0 flex-1 overflow-y-auto">
          {isGuest && (
            <button
              type="button"
              className="mb-4 text-sm font-medium text-primary hover:text-primary-hover"
              onClick={() => setKeepAccessOpen(true)}
            >
              {tAuth("keepAccessLink")}
            </button>
          )}
          <Outlet />
        </main>
      </div>
      {keepAccessSheet}
    </>
  );
}
