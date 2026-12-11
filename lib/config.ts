/**
 * Project-wide constants that are safe to import from client and server code.
 *
 * Currency decision (2026-12-11): Philippine peso (PHP) for the first release.
 * Prices are stored and compared as whole pesos, so formatting never rounds a
 * fractional centavo.
 */
export const CURRENCY = "PHP" as const;
export const CURRENCY_LOCALE = "en-PH" as const;

const priceFormatter = new Intl.NumberFormat(CURRENCY_LOCALE, {
  style: "currency",
  currency: CURRENCY,
  maximumFractionDigits: 0,
});

/** Format a whole-peso amount, e.g. 1499 -> "₱1,499". */
export function formatPrice(amount: number): string {
  return priceFormatter.format(amount);
}
