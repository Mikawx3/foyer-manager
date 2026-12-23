import type { Category, Tenant } from "@foyer/types";
import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { getCategoryDisplayName } from "../../lib/category-label.ts";
import { selectClassName } from "../forms/FormField.tsx";
import { CategoryIcon } from "./CategoryIcon.tsx";
import { PhoneSegmented } from "./PhoneUi.tsx";

/** Categories as big icons: one tap instead of a list to open. */
export function PhoneCategoryGrid({
  categories,
  value,
  onChange,
  onCreate,
  error,
}: {
  categories: Category[];
  value: string;
  onChange: (categoryId: string) => void;
  onCreate?: () => void;
  error?: string;
}) {
  const { t } = useTranslation("common");
  const { t: tPhone } = useTranslation("phone");
  const { t: tCategories } = useTranslation("categories");
  const tile =
    "flex min-w-0 flex-col items-center gap-1.5 rounded-2xl text-[11px] tracking-[-0.02em] text-stone-900 max-[359px]:text-[10px] transition active:scale-95";

  return (
    <div>
      <div
        role="group"
        aria-label={t("category")}
        className="grid grid-cols-[repeat(5,minmax(0,1fr))] gap-y-3.5"
      >
        {categories.map((category) => {
          const selected = category.id === value;
          return (
            <button
              key={category.id}
              type="button"
              aria-pressed={selected}
              className={`${tile} ${selected ? "font-bold" : "font-medium"}`}
              onClick={() => onChange(category.id)}
            >
              <CategoryIcon category={category} size="lg" choice={selected ? "on" : "off"} />
              <span className="-mx-1 line-clamp-2 w-[calc(100%+0.5rem)] text-center leading-tight break-words">
                {getCategoryDisplayName(category, tCategories)}
              </span>
            </button>
          );
        })}
        {onCreate && (
          <button type="button" className={`${tile} font-medium`} onClick={onCreate}>
            <span className="grid h-12 w-12 place-items-center rounded-full border-2 border-dashed border-stone-400 text-stone-700">
              <Plus className="h-[22px] w-[22px]" strokeWidth={2} aria-hidden />
            </span>
            {tPhone("newCategory")}
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-negative">{error}</p>}
    </div>
  );
}

/** A short name on the left and its choices on the right. */
export function PhoneChoiceLine({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="w-[76px] shrink-0 text-sm font-semibold text-stone-900">{label}</span>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {error && <p className="mt-1 text-sm text-negative">{error}</p>}
    </div>
  );
}

export type ExpenseSharing = "shared" | "personal" | "custom";

export function PhoneSharingChoice({
  value,
  onChange,
}: {
  value: ExpenseSharing;
  onChange: (value: ExpenseSharing) => void;
}) {
  const { t } = useTranslation("phone");
  return (
    <PhoneSegmented
      tone="form"
      label={t("sharing")}
      value={value}
      onChange={onChange}
      options={(["shared", "personal", "custom"] as const).map((option) => ({
        value: option,
        label: t(`sharingOption.${option}`),
      }))}
    />
  );
}

/** Past this the names would be cut in the side by side choice, so a list takes over. */
const MAX_SIDE_BY_SIDE = 3;
const MAX_SIDE_BY_SIDE_LETTERS = 24;

export function PhonePayerChoice({
  tenants,
  selfTenantId,
  value,
  onChange,
}: {
  tenants: Tenant[];
  /** Shown as "you" instead of their name. */
  selfTenantId: string | undefined;
  value: string;
  onChange: (tenantId: string) => void;
}) {
  const { t } = useTranslation("common");
  const { t: tPhone } = useTranslation("phone");
  const options = tenants.map((tenant) => ({
    value: tenant.id,
    label: tenant.id === selfTenantId ? tPhone("you") : tenant.name,
  }));
  const letters = options.reduce((total, option) => total + option.label.length, 0);

  if (options.length > MAX_SIDE_BY_SIDE || letters > MAX_SIDE_BY_SIDE_LETTERS) {
    return (
      <select
        className={selectClassName}
        aria-label={t("paidBy")}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {value === "" && <option value="">{t("selectMember")}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <PhoneSegmented
      tone="form"
      label={t("paidBy")}
      value={value}
      onChange={onChange}
      options={options}
    />
  );
}
