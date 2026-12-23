import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../hooks/useFormat.ts";
import { currentMonthValue } from "../../lib/expense-list-filters.ts";
import { formatMonthShortLabel, parseMonthKey } from "../../lib/income-stats.ts";
import { Modal } from "../ui/Modal.tsx";
import { quietButton, roundButton } from "./screen-classes.ts";

/** "décembre", or "décembre 2025" when the year is not the current one. */
export function monthName(month: string, locale: string): string {
  const sameYear = month.slice(0, 4) === currentMonthValue().slice(0, 4);
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    ...(!sameYear && { year: "numeric" }),
  }).format(parseMonthKey(month));
}

interface MonthPickerProps {
  month: string;
  onChange: (month: string) => void;
  /** Text of the button. The month name when absent. */
  label?: string;
}

export function MonthPicker({ month, onChange, label }: MonthPickerProps) {
  const { t } = useTranslation("app");
  const { locale } = useFormat();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const current = currentMonthValue();

  const step = (months: number) => {
    const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + months, 1));
    onChange(next.toISOString().slice(0, 7));
  };
  const arrow =
    "hidden h-10 w-10 shrink-0 place-items-center rounded-full text-stone-900 transition hover:bg-[#efede7] desk:grid";

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div className="flex items-center gap-1 desk:-mx-2">
      <button type="button" className={arrow} aria-label={t("previousMonth")} onClick={() => step(-1)}>
        <ChevronLeft className="h-5 w-5" strokeWidth={2.2} aria-hidden />
      </button>
      <button
        type="button"
        aria-haspopup="dialog"
        className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-stone-900 hover:opacity-70 active:opacity-70"
        onClick={() => {
          setYear(Number(month.slice(0, 4)));
          setOpen(true);
        }}
      >
        {label ?? monthName(month, locale)}
        <ChevronDown className="h-4 w-4 shrink-0" strokeWidth={2.4} aria-hidden />
      </button>
      <button type="button" className={arrow} aria-label={t("nextMonth")} onClick={() => step(1)}>
        <ChevronRight className="h-5 w-5" strokeWidth={2.2} aria-hidden />
      </button>
      <Modal title={t("chooseMonth")} open={open} onClose={() => setOpen(false)}>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              className={`${roundButton} bg-[#efede7]`}
              onClick={() => setYear((value) => value - 1)}
              aria-label={t("previousYear")}
            >
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
            <p className="text-lg font-bold tabular-nums text-stone-900" aria-live="polite">
              {year}
            </p>
            <button
              type="button"
              className={`${roundButton} bg-[#efede7]`}
              onClick={() => setYear((value) => value + 1)}
              aria-label={t("nextYear")}
            >
              <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 12 }, (_, index) => {
              const value = `${year}-${String(index + 1).padStart(2, "0")}`;
              const selected = value === month;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => choose(value)}
                  className={`min-h-12 rounded-2xl text-[15px] font-semibold capitalize transition active:scale-[0.97] ${
                    selected
                      ? "bg-stone-900 text-white"
                      : value === current
                        ? "bg-[#efede7] text-primary"
                        : "bg-[#f5f4f0] text-stone-900"
                  }`}
                >
                  {formatMonthShortLabel(value, locale)}
                </button>
              );
            })}
          </div>
          {month !== current && (
            <button type="button" className={quietButton} onClick={() => choose(current)}>
              {t("backToCurrentMonth")}
            </button>
          )}
        </div>
      </Modal>
    </div>
  );
}
