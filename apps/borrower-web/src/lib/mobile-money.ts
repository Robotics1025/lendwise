/** Display helpers for the borrower's mobile money line (stored as 2567XXXXXXXX). */

const MTN = ["76", "77", "78"];
const AIRTEL = ["70", "74", "75"];

export function mobileMoneyProvider(msisdn: string): string {
  const prefix = msisdn.slice(3, 5);
  if (MTN.includes(prefix)) return "MTN MoMo";
  if (AIRTEL.includes(prefix)) return "Airtel Money";
  return "Mobile money";
}

/** "256772123456" → "+256 772 123 456". Anything unexpected is shown as stored. */
export function formatUgMobile(msisdn: string): string {
  const match = /^256(\d{3})(\d{3})(\d{3})$/.exec(msisdn);
  return match ? `+256 ${match[1]} ${match[2]} ${match[3]}` : msisdn;
}

export function firstName(displayName: string | null): string {
  return displayName?.trim().split(/\s+/)[0] ?? "";
}

export function initialsOf(displayName: string | null): string {
  const parts = displayName?.trim().split(/\s+/).filter(Boolean) ?? [];
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
