import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../hooks/useFormat.ts";
import { currentMonthValue } from "../../lib/expense-list-filters.ts";
import { formatMonthShortLabel, parseMonthKey } from "../../lib/income-stats.ts";
import { Modal } from "../ui/Modal.tsx";
import { phoneQuiet, phoneRoundButton } from "./phone-classes.ts";

/** "décembre", or "décembre 2025" when the year is not the current one. */
export function phoneMonthName(month: string, locale: string): string {
  const sameYear = month.slice(0, 4) === currentMonthValue().slice(0, 4);
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    ...(!sameYear && { year: "numeric" }),
  }).format(parseMonthKey(month));
}

interface PhoneMonthPickerProps {
  month: string;
  onChange: (month: string) => void;
  /** Text of the button. The month name when absent. */
  label?: string;
  className?: string;
}

export function PhoneMonthPicker({ month, onChange, label, className }: PhoneMonthPickerProps) {
  const { t } = useTranslation("phone");
  const { locale } = useFormat();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const current = currentMonthValue();

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className={
          className ??
          "inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-stone-900 active:opacity-70"
        }
        onClick={() => {
          setYear(Number(month.slice(0, 4)));
          setOpen(true);
        }}
      >
        {label ?? phoneMonthName(month, locale)}
        <ChevronDown className="h-4 w-4 shrink-0" strokeWidth={2.4} aria-hidden />
      </button>
      <Modal title={t("chooseMonth")} open={open} onClose={() => setOpen(false)}>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              className={`${phoneRoundButton} bg-[#efede7]`}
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
              className={`${phoneRoundButton} bg-[#efede7]`}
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
            <button type="button" className={phoneQuiet} onClick={() => choose(current)}>
              {t("backToCurrentMonth")}
            </button>
          )}
        </div>
      </Modal>
    </>
  );
}
