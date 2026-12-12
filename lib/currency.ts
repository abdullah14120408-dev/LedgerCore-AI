// LedgerCore AI — display currency preference.
// Formatting only: amounts are never converted between currencies
// (no exchange rate is invented); the chosen currency only changes
// how a figure the user entered is displayed.
export const CURRENCIES = [
  { code: "PKR", label: "PKR — Pakistani Rupee", locale: "en-PK" },
  { code: "USD", label: "USD — US Dollar", locale: "en-US" },
  { code: "EUR", label: "EUR — Euro", locale: "en-IE" },
  { code: "GBP", label: "GBP — British Pound", locale: "en-GB" },
  { code: "AED", label: "AED — UAE Dirham", locale: "en-AE" },
  { code: "SAR", label: "SAR — Saudi Riyal", locale: "en-SA" },
] as const;
export type CurrencyCode = (typeof CURRENCIES)[number]["code"];
const KEY = "lc.currency";

export function getCurrency(): CurrencyCode {
  if (typeof window === "undefined") return "PKR";
  try {
    const v = localStorage.getItem(KEY);
    return CURRENCIES.some((c) => c.code === v) ? (v as CurrencyCode) : "PKR";
  } catch {
    return "PKR";
  }
}
export function setCurrency(code: CurrencyCode) {
  try {
    localStorage.setItem(KEY, code);
    window.dispatchEvent(new Event("lc-currency-changed"));
  } catch {
    /* storage unavailable */
  }
}
export function formatMoney(n: number, code: CurrencyCode = getCurrency()): string {
  const locale = CURRENCIES.find((c) => c.code === code)?.locale ?? "en-US";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${code} ${n.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
  }
}
