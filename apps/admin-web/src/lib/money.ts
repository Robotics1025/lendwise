/** "UGX 24.5M": short money for cards. */
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export const shortMoney = (amount: string | number | null | undefined, currency = "UGX") => `${currency} ${compact.format(Number(amount) || 0)}`;

/** "1,500,000". */
const grouped = new Intl.NumberFormat("en");
export const plainMoney = (amount: string | number | null | undefined) => grouped.format(Number(amount) || 0);

/** "UGX 1,500,000". */
export const fullMoney = (amount: string | number | null | undefined, currency = "UGX") => `${currency} ${plainMoney(amount)}`;

/** "5 Dec 2026" in Kampala time; a bare date stays that date. */
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", day: "numeric", month: "short", year: "numeric" });
export function dayText(iso: string | null | undefined): string {
  if (!iso) return "—";
  return day.format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso));
}

/** "0772 123 456" from "256772123456". */
export function phoneText(p: string | null | undefined): string {
  if (!p) return "—";
  return p.replace(/^\+?256/, "0");
}
