const whole = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });

/** Rounded to the euro: summaries, budgets, hero. */
export const eur = (cents: number) => whole.format(Math.round(cents / 100));
/** To the cent: individual operations. */
export const eurExact = (cents: number) => exact.format(cents / 100);
/** Signed operation amount: "−1,80 €" / "+4 600,00 €". */
export const signed = (cents: number) => (cents > 0 ? "+" : "−") + exact.format(Math.abs(cents) / 100);

export const parseDay = (iso: string) => new Date(`${iso}T12:00:00`);
export const dayLabel = (iso: string) =>
  parseDay(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
export const shortDay = (iso: string) =>
  parseDay(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
export const monthLabel = (month: string) =>
  parseDay(`${month}-01`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
export const decimal = (n: number | null) =>
  n === null ? "—" : n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
