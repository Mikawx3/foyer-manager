/** `phone:` applies inside the signed-in app only, below the `lg` size (see index.css). */
export const pageTitle =
  "text-lg font-semibold tracking-tight text-stone-900 md:text-2xl phone:text-[28px] phone:leading-tight phone:font-bold phone:tracking-[-0.02em]";

export const pageSubtitle = "mt-1 text-base text-stone-600 md:text-sm";

export const card =
  "rounded-2xl border border-stone-200/50 bg-surface p-4 shadow-none transition phone:rounded-3xl phone:border-transparent";

export const cardInteractive =
  "block rounded-2xl border border-stone-200/50 bg-surface p-4 shadow-none transition hover:border-primary/20 hover:bg-stone-50/80 active:bg-stone-100/60 phone:rounded-3xl phone:border-transparent";

export const kpiCard =
  "@container min-w-0 rounded-2xl bg-stone-100/50 p-4 ring-1 ring-stone-200/35";

export const kpiCardInteractive =
  `${kpiCard} block transition hover:bg-stone-100/70 hover:ring-primary/15 active:bg-stone-100/90`;

export const kpiAmount =
  "font-semibold tabular-nums tracking-tight text-stone-900 text-[clamp(0.875rem,11cqw,1.25rem)] leading-tight";

export const btnPrimary =
  "inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 py-2 text-base font-medium text-white hover:bg-primary-hover active:scale-[0.98] active:opacity-90 disabled:opacity-50 md:text-sm phone:min-h-12 phone:rounded-full phone:px-6 phone:text-[15px] phone:font-bold";

export const btnSecondary =
  "inline-flex min-h-11 items-center justify-center text-base font-medium text-primary hover:text-primary-hover active:scale-[0.98] active:opacity-80 disabled:opacity-50 md:text-sm phone:text-[15px] phone:font-semibold";

export const btnDangerText =
  "inline-flex min-h-11 items-center justify-center text-base font-medium text-negative hover:opacity-80 active:scale-[0.98] disabled:opacity-50 md:text-sm";

export const iconBtn =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 active:bg-stone-200 active:scale-[0.97] phone:rounded-full phone:text-stone-600";

export const bottomSheetPanel =
  "relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-xl md:rounded-xl phone:rounded-t-[28px] phone:border-transparent phone:md:rounded-[28px]";

export const modalSizeClass = {
  md: "md:max-w-lg",
  xl: "md:max-w-3xl",
} as const;

export const amount = "font-mono tabular-nums font-semibold text-stone-900 phone:font-sans phone:font-bold";

export const amountLg = `${amount} text-lg`;

export const formCard = `${card} space-y-4 phone:in-[[role=dialog]]:p-0`;

export const inlineError = "text-sm text-negative";

export const householdNavLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition active:opacity-80 ${
    isActive
      ? "bg-primary text-white shadow-sm"
      : "text-stone-700 hover:bg-stone-100"
  }`;

export const pageActionsRow = "flex flex-wrap items-start justify-between gap-4";
