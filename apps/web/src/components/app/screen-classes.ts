/** Building blocks of the screens of a household. One accent colour, white cards, no borders. */
export const screenTitle = "text-[28px] leading-tight font-bold tracking-[-0.02em] text-stone-900";

export const panel = "overflow-hidden rounded-3xl bg-surface";

export const panelTitle = "text-[15px] font-bold text-stone-900 desk:text-base";

export const listRow =
  "flex w-full items-center gap-3 px-4 py-1.5 text-left text-stone-900 transition enabled:active:bg-stone-100 desk:px-5 desk:hover:bg-[#f9f8f5]";

export const mutedText = "text-[#6b645f]";

export const rowAmount = "font-bold whitespace-nowrap tabular-nums";

export const bigAmount =
  "text-[clamp(2.25rem,13vw,3.125rem)] leading-[1.1] font-bold tracking-[-0.04em] whitespace-nowrap tabular-nums text-stone-900 desk:text-[3.5rem]";

export const textLink =
  "inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary hover:text-primary-hover active:opacity-70 disabled:opacity-50";

export const mainButton =
  "inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-bold text-white transition hover:bg-primary-hover active:scale-[0.98] disabled:bg-[#e8e6df] disabled:text-[#57504b] desk:min-h-12 desk:text-[15px]";

export const quietButton =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#efede7] px-6 text-[15px] font-semibold text-stone-900 transition hover:bg-[#e8e6df] active:scale-[0.98] disabled:opacity-50";

export const smallButton =
  "inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-white transition hover:bg-primary-hover active:scale-[0.97] disabled:opacity-50 desk:min-h-10";

export const smallQuietButton =
  "inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-[#efede7] px-4 text-sm font-semibold text-stone-900 transition hover:bg-[#e8e6df] active:scale-[0.97] disabled:opacity-50 desk:min-h-10";

export const roundButton =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-stone-900 transition hover:bg-[#efede7] active:scale-95 active:bg-stone-100 disabled:opacity-40";

/** Search field laid on the ground of the page. */
export const searchField =
  "min-h-12 w-full rounded-full border-0 bg-surface px-5 text-base text-stone-900 placeholder:text-[#6b645f] focus:ring-2 focus:ring-primary focus:outline-none desk:min-h-11 desk:text-[15px]";
