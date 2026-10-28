import type { ApplicationStatus } from "@lendwise/api-types";

export type SlaTone = "neutral" | "warning" | "danger";

export interface SlaState {
  tone: SlaTone;
  label: string;
}

const HOUR = 3_600_000;
const OPEN: ApplicationStatus[] = ["submitted", "in_review"];

export function isOpen(status: ApplicationStatus): boolean {
  return OPEN.includes(status);
}

/**
 * SLA chip per plan C2: more than 4 h left is neutral, 4 h or less is a warning ("Due in 3h"),
 * past the deadline is danger ("Overdue 2h"). Decided applications have no SLA.
 */
export function slaState(dueIso: string, now: Date): SlaState | null {
  const due = new Date(dueIso).getTime();
  if (Number.isNaN(due)) return null;
  const diff = due - now.getTime();
  if (diff < 0) {
    const late = Math.floor(-diff / HOUR);
    return { tone: "danger", label: late < 1 ? "Overdue <1h" : `Overdue ${late}h` };
  }
  const hours = Math.floor(diff / HOUR);
  if (diff <= 4 * HOUR) return { tone: "warning", label: hours < 1 ? "Due in <1h" : `Due in ${hours}h` };
  if (hours < 48) return { tone: "neutral", label: `Due in ${hours}h` };
  return { tone: "neutral", label: `Due in ${Math.floor(hours / 24)}d` };
}

const kampalaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" });

/** Whether the instant falls on today's calendar date in Kampala (the "Due today" view). */
export function isDueToday(dueIso: string, now: Date): boolean {
  const due = new Date(dueIso);
  if (Number.isNaN(due.getTime())) return false;
  return kampalaDay.format(due) === kampalaDay.format(now);
}
