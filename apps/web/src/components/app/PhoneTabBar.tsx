import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";
import { householdTabPath, type HouseholdTab } from "../../lib/household-tabs.ts";
import { useAddExpense } from "./AddExpense.tsx";
import { TAB_LOOK } from "./tab-look.ts";

function TabLink({ householdId, tab }: { householdId: string; tab: HouseholdTab }) {
  const { t } = useTranslation("app");
  const { labelKey, icon: Icon } = TAB_LOOK[tab];
  return (
    <NavLink
      to={householdTabPath(householdId, tab)}
      className={({ isActive }) =>
        `flex h-[60px] min-w-0 flex-col items-center justify-center gap-1 rounded-[30px] text-xs transition active:scale-95 max-[359px]:text-[11px] max-[359px]:tracking-[-0.02em] ${
          isActive ? "font-bold text-stone-900" : "font-medium text-[#6b645f]"
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon className="h-6 w-6" strokeWidth={isActive ? 2.4 : 1.8} aria-hidden />
          <span className="max-w-full truncate">{t(labelKey)}</span>
        </>
      )}
    </NavLink>
  );
}

export function PhoneTabBar({ householdId, tabs }: { householdId: string; tabs: HouseholdTab[] }) {
  const { t } = useTranslation("nav");
  const { t: tExpenses } = useTranslation("expenses");
  const { canAdd, open } = useAddExpense();

  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-14 bg-bg"
      />
      <nav
        aria-label={t("mainNavigation")}
        className="fixed inset-x-4 bottom-[max(18px,env(safe-area-inset-bottom,0px))] z-40 mx-auto grid h-[72px] max-w-lg grid-cols-5 items-center rounded-[36px] bg-surface px-2 shadow-[0_8px_24px_rgba(28,25,23,0.12)]"
      >
        {tabs.slice(0, 2).map((tab) => (
          <TabLink key={tab} householdId={householdId} tab={tab} />
        ))}
        <button
          type="button"
          onClick={open}
          disabled={!canAdd}
          aria-label={tExpenses("newExpense")}
          className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary text-white transition active:scale-95 disabled:opacity-40"
        >
          <Plus className="h-[26px] w-[26px]" strokeWidth={2.4} aria-hidden />
        </button>
        {tabs.slice(2).map((tab) => (
          <TabLink key={tab} householdId={householdId} tab={tab} />
        ))}
      </nav>
    </>
  );
}
