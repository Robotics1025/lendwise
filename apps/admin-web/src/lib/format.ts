/**
 * Display-only formatting. The amount arrives as a decimal string; we format it
 * for humans but never do arithmetic on it in the browser.
 */
export function formatMoney(amount: string, currency: string): string {
  if (!/^\d{1,18}(\.\d{1,4})?$/.test(amount)) return `${currency} ${amount}`;
  try {
    // Intl accepts numeric strings (exact decimal formatting in modern engines;
    // older ones fall back to Number which is fine for display of <= 18 digits).
    const formatter = new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency,
      currencyDisplay: "code",
      maximumFractionDigits: currency === "UGX" ? 0 : 2,
      minimumFractionDigits: 0,
    });
    return formatter.format(amount as unknown as number);
  } catch {
    return `${currency} ${amount}`;
  }
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-UG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Kampala",
  }).format(d) + " EAT";
}

export function formatTerm(months: number): string {
  return `${months} ${months === 1 ? "month" : "months"}`;
}

export function outcomeLabel(outcome: "approve" | "reject"): string {
  return outcome === "approve" ? "Approved" : "Rejected";
}
