export function formatCurrency(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
  }).format(amount);
}

export function formatSignedCurrency(amount: number, locale: string): string {
  const formatted = formatCurrency(Math.abs(amount), locale);
  if (amount > 0) {
    return `+${formatted}`;
  }
  if (amount < 0) {
    return `−${formatted}`;
  }
  return formatted;
}

export function formatDate(date: string | Date, locale: string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}

/** "12 déc.", with the year when it is not the current one. */
/** A bank line: in its own currency, which may not be the one of the household. */
export function formatBankAmount(line: { amount: number; currency: string }, locale: string): string {
  return line.currency === "EUR"
    ? formatCurrency(line.amount, locale)
    : `${line.amount.toFixed(2)} ${line.currency}`;
}

export function formatShortDate(date: string, locale: string, today: Date = new Date()): string {
  const d = new Date(date);
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== today.getFullYear() && { year: "numeric" }),
  }).format(d);
}

/** `rate` is out of 100: 68.3 gives "68,3 %" in French. */
export function formatPercent(rate: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(
    rate / 100,
  );
}
