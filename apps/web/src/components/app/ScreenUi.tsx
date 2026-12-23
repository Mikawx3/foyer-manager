import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { mutedText, roundButton, screenTitle } from "./screen-classes.ts";

export function Screen({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3.5 desk:gap-5">{children}</div>;
}

/** On a computer: what matters most on the left, the smaller cards on the right. */
export function Columns({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_300px] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-5">{main}</div>
      <div className="flex min-w-0 flex-col gap-5">{side}</div>
    </div>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex min-h-11 items-center justify-between gap-2 desk:gap-6">
      <div className="min-w-0">
        <h1 className={screenTitle}>{title}</h1>
        {subtitle}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </header>
  );
}

/** Screens reached from a tab: a way back on the left, the name in the middle. */
export function BackHeader({ title, backTo }: { title: string; backTo: string }) {
  const { t } = useTranslation("common");
  return (
    <header className="grid min-h-11 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 desk:min-h-12">
      <Link to={backTo} className={roundButton} aria-label={t("back")}>
        <ChevronLeft className="h-5 w-5" strokeWidth={2.2} aria-hidden />
      </Link>
      <h1 className="truncate text-center text-[17px] font-bold text-stone-900 desk:pl-2 desk:text-left desk:text-[1.75rem] desk:tracking-[-0.03em]">
        {title}
      </h1>
    </header>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full bg-[#fde9d0] font-bold text-[#8a4a05] ${
        size === "lg" ? "h-16 w-16 text-2xl" : "h-10 w-10 text-base"
      }`}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export function IconCircle({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#efede7] text-stone-900"
    >
      {children}
    </span>
  );
}

export function RowChevron() {
  return <ChevronRight className={`h-5 w-5 shrink-0 ${mutedText}`} strokeWidth={2} aria-hidden />;
}

interface SegmentedOption<Value extends string> {
  value: Value;
  label: string;
}

/** One choice among a few, always visible. */
export function Segmented<Value extends string>({
  options,
  value,
  onChange,
  label,
  tone = "ground",
}: {
  options: SegmentedOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  label: string;
  /** `ground`: on the page. `form`: on a white sheet, where the choice is dark. */
  tone?: "ground" | "form";
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`flex max-w-full overflow-x-auto rounded-3xl p-1 desk:self-start [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
        tone === "ground" ? "bg-[#e8e6df]" : "bg-[#f0efea]"
      }`}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const selectedClass =
          tone === "ground" ? "bg-surface text-stone-900" : "bg-stone-900 text-white";
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`min-h-11 flex-[1_0_auto] rounded-[20px] px-2.5 text-sm font-semibold whitespace-nowrap transition max-[359px]:px-1.5 max-[359px]:text-[13px] desk:min-h-10 ${tone === "ground" ? "desk:px-4" : ""} ${
              selected ? selectedClass : "text-stone-900 hover:opacity-70 active:opacity-70"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyNote({ title, description }: { title: string; description?: string }) {
  return (
    <div className="px-6 py-10 text-center">
      <p className="text-balance text-lg font-bold text-stone-900">{title}</p>
      {description && <p className={`mt-1.5 text-[15px] ${mutedText}`}>{description}</p>}
    </div>
  );
}

/** Label on the left, value on the right, inside the detail sheets. */
export function DetailLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 text-[15px]">
      <dt className={`shrink-0 ${mutedText}`}>{label}</dt>
      <dd className="min-w-0 text-right font-semibold break-words text-stone-900">{children}</dd>
    </div>
  );
}
