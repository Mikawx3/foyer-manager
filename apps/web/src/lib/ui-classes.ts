/** `app:` applies inside the signed-in app only, below the `lg` size (see index.css). */
export const pageTitle =
  "text-lg font-semibold tracking-tight text-stone-900 md:text-2xl app:text-[28px] app:leading-tight app:font-bold app:tracking-[-0.02em]";

export const pageSubtitle = "mt-1 text-base text-stone-600 md:text-sm";

export const card =
  "rounded-2xl border border-stone-200/50 bg-surface p-4 shadow-none transition app:rounded-3xl app:border-transparent";

export const cardInteractive =
  "block rounded-2xl border border-stone-200/50 bg-surface p-4 shadow-none transition hover:border-primary/20 hover:bg-stone-50/80 active:bg-stone-100/60 app:rounded-3xl app:border-transparent";

export const btnPrimary =
  "inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 py-2 text-base font-medium text-white hover:bg-primary-hover active:scale-[0.98] active:opacity-90 disabled:opacity-50 md:text-sm app:min-h-12 app:rounded-full app:px-6 app:text-[15px] app:font-bold";

export const btnSecondary =
  "inline-flex min-h-11 items-center justify-center text-base font-medium text-primary hover:text-primary-hover active:scale-[0.98] active:opacity-80 disabled:opacity-50 md:text-sm app:text-[15px] app:font-semibold";

export const btnDangerText =
  "inline-flex min-h-11 items-center justify-center text-base font-medium text-negative hover:opacity-80 active:scale-[0.98] disabled:opacity-50 md:text-sm";

export const iconBtn =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 active:bg-stone-200 active:scale-[0.97] app:rounded-full app:text-stone-600";

export const bottomSheetPanel =
  "relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-xl md:rounded-xl app:rounded-t-[28px] app:border-transparent app:md:rounded-[28px]";

export const modalSizeClass = {
  md: "md:max-w-lg",
  xl: "md:max-w-3xl",
} as const;

export const amount = "font-mono tabular-nums font-semibold text-stone-900 app:font-sans app:font-bold";

export const amountLg = `${amount} text-lg`;

export const formCard = `${card} space-y-4 app:in-[[role=dialog]]:p-0`;

export const inlineError = "text-sm text-negative";
