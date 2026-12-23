import { useEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation, useParams } from "react-router-dom";
import { useDeploymentMode } from "../../contexts/DeploymentModeContext.tsx";
import { useHouseholdData } from "../../hooks/useHouseholdData.ts";
import { useIsDesktop } from "../../hooks/useIsDesktop.ts";
import { useSwipeTabs } from "../../hooks/useSwipeTabs.ts";
import {
  calendarDayKey,
  dismissGuestPrompt,
  GUEST_FIRST_EXPENSE_EVENT,
  isGuestPromptDismissed,
  recordGuestVisit,
  shouldPromptGuestAccount,
} from "../../lib/guest-account-prompt.ts";
import { activeHouseholdTab, householdTabPath, householdTabs } from "../../lib/household-tabs.ts";
import { AddExpenseProvider } from "../app/AddExpense.tsx";
import { KeepAccessContext } from "../app/KeepAccess.tsx";
import { PhoneTabBar } from "../app/PhoneTabBar.tsx";
import { SideMenu } from "../app/SideMenu.tsx";
import { GuestKeepAccess } from "../tenants/GuestKeepAccess.tsx";

/** The frame around every screen of a household: a menu on the left, or a bar at the bottom. */
export function HouseholdLayout() {
  const { id = "" } = useParams<{ id: string }>();
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();
  const phoneContentRef = useRef<HTMLElement>(null);
  const { googleClientId } = useDeploymentMode();
  const data = useHouseholdData(id);
  const { canEdit, isGuest, selfTenantId } = data;
  const [visitCount, setVisitCount] = useState(0);
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [firstExpenseJustSaved, setFirstExpenseJustSaved] = useState(false);
  const [keepAccessOpen, setKeepAccessOpen] = useState(false);
  const keepAccess = useMemo(() => ({ open: () => setKeepAccessOpen(true) }), []);

  const tabs = householdTabs(canEdit);
  useSwipeTabs(phoneContentRef, {
    paths: tabs.map((tab) => householdTabPath(id, tab)),
    index: activeHouseholdTab(pathname, id, tabs),
    enabled: !isDesktop,
  });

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

  return (
    <KeepAccessContext.Provider value={keepAccess}>
      <AddExpenseProvider householdId={id}>
        {isDesktop ? (
          <div className="mx-auto flex max-w-[1440px]">
            <SideMenu householdId={id} tabs={tabs} data={data} />
            <main className="min-w-0 flex-1 px-6 pt-7 pb-12 xl:px-10">
              <Outlet />
            </main>
          </div>
        ) : (
          <>
            <main
              ref={phoneContentRef}
              className="mx-auto min-h-[70dvh] max-w-lg touch-pan-y touch-pinch-zoom pb-32"
            >
              <Outlet />
            </main>
            <PhoneTabBar householdId={id} tabs={tabs} />
          </>
        )}
      </AddExpenseProvider>
      {isGuest && (
        <GuestKeepAccess
          open={showKeepAccess}
          onClose={closeKeepAccess}
          householdId={id}
          tenantId={selfTenantId}
          googleClientId={googleClientId}
        />
      )}
    </KeepAccessContext.Provider>
  );
}
