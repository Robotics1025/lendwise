/** Which alerts the bell shows. Kept per browser (no server setting exists for staff alerts). */
export type AlertKind = "applications" | "overdue" | "payments" | "failed" | "support";
export const ALERT_LABELS: Record<AlertKind, string> = {
  applications: "New loan applications",
  overdue: "Overdue loan alerts",
  payments: "Successful payments",
  failed: "Failed payments",
  support: "New support messages",
};
const KEY = "lw.notifications.prefs";

export function readPrefs(): Record<AlertKind, boolean> {
  const all = { applications: true, overdue: true, payments: true, failed: true, support: true };
  try {
    return { ...all, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Record<AlertKind, boolean>>) };
  } catch {
    return all;
  }
}

export function writePrefs(p: Record<AlertKind, boolean>) {
  localStorage.setItem(KEY, JSON.stringify(p));
}
