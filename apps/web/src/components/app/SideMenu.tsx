import { ChevronsUpDown, KeyRound, Plus, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, NavLink } from "react-router-dom";
import type { HouseholdData } from "../../hooks/useHouseholdData.ts";
import { householdTabPath, type HouseholdTab } from "../../lib/household-tabs.ts";
import { AppLogo } from "../brand/AppLogo.tsx";
import { AccountMenu } from "./AccountMenu.tsx";
import { useAddExpense } from "./AddExpense.tsx";
import { useKeepAccess } from "./KeepAccess.tsx";
import { TAB_LOOK } from "./tab-look.ts";
import { mainButton } from "./screen-classes.ts";

const itemClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-12 items-center gap-3 rounded-full px-4 text-[15px] transition ${
    isActive
      ? "bg-surface font-bold text-stone-900"
      : "font-medium text-[#57504b] hover:bg-[#efede7] hover:text-stone-900"
  }`;

/** On a computer: the tabs of the household on the left, with the same "new expense" button. */
export function SideMenu({
  householdId,
  tabs,
  data,
}: {
  householdId: string;
  tabs: HouseholdTab[];
  data: HouseholdData;
}) {
  const { t } = useTranslation("nav");
  const { t: tApp } = useTranslation("app");
  const { t: tAuth } = useTranslation("auth");
  const { t: tCommon } = useTranslation("common");
  const { t: tExpenses } = useTranslation("expenses");
  const { canAdd, open } = useAddExpense();
  const keepAccess = useKeepAccess();

  return (
    <aside className="sticky top-0 z-40 flex h-dvh w-60 shrink-0 flex-col gap-5 overflow-y-auto py-6 pl-5">
      <Link
        to="/households"
        className="flex min-h-11 items-center gap-2.5 rounded-full px-4 transition hover:opacity-80"
      >
        <AppLogo className="h-7 w-7" />
        <span className="text-[17px] font-bold tracking-[-0.02em] text-stone-900">
          {tCommon("appName")}
        </span>
      </Link>

      <button type="button" onClick={open} disabled={!canAdd} className={`${mainButton} shrink-0 px-4`}>
        <Plus className="h-5 w-5" strokeWidth={2.4} aria-hidden />
        {tExpenses("newExpense")}
      </button>

      <nav aria-label={t("mainNavigation")} className="flex flex-col gap-1">
        {tabs.map((tab) => {
          const { labelKey, icon: Icon } = TAB_LOOK[tab];
          return (
            <NavLink key={tab} to={householdTabPath(householdId, tab)} className={itemClass}>
              <Icon className="h-5 w-5 shrink-0" strokeWidth={2} aria-hidden />
              {tApp(labelKey)}
            </NavLink>
          );
        })}
        {data.canEdit && (
          <NavLink to={`/households/${householdId}/settings`} className={itemClass}>
            <Settings className="h-5 w-5 shrink-0" strokeWidth={2} aria-hidden />
            {t("settings")}
          </NavLink>
        )}
      </nav>

      <div className="mt-auto flex flex-col gap-1">
        {data.isGuest && (
          <button
            type="button"
            onClick={keepAccess.open}
            className="flex min-h-12 items-center gap-3 rounded-full px-4 text-left text-sm font-bold text-primary transition hover:bg-[#efede7]"
          >
            <KeyRound className="h-5 w-5 shrink-0" strokeWidth={2} aria-hidden />
            {tAuth("keepAccessLink")}
          </button>
        )}
        {data.household && (
          <Link
            to="/households"
            aria-label={tApp("switchHousehold", { name: data.household.name })}
            className="flex min-h-12 items-center gap-3 rounded-full px-4 text-[15px] font-medium text-[#57504b] transition hover:bg-[#efede7] hover:text-stone-900"
          >
            <ChevronsUpDown className="h-5 w-5 shrink-0" strokeWidth={2} aria-hidden />
            <span className="truncate">{data.household.name}</span>
          </Link>
        )}
        <AccountMenu householdId={householdId} data={data} withName />
      </div>
    </aside>
  );
}
