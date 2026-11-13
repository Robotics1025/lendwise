/**
 * Support tickets for staff (ADR 0016, docs/api/mvp-contract.md "Support tickets"). Kept out of
 * client-api.ts so the support inbox stays one self-contained area of the console.
 */
import type {
  Role,
  StaffRole,
  StaffSupportTicket,
  StaffSupportTicketDetail,
  StaffSupportTicketPage,
  SupportCategory,
  SupportMessage,
  SupportTicketStatus,
} from "@lendwise/api-types";

import { request, type ApiResult } from "./client-api";
import { formatIsoDate } from "./format";
import { hasAny } from "./roles";

/** Who may read the inbox (the backend still enforces it). */
export const SUPPORT_READERS: readonly StaffRole[] = ["operations", "loan_officer", "credit_manager", "admin", "auditor"];
/** Who may reply and change a ticket's status: every reader except auditors. */
export const SUPPORT_RESPONDERS: readonly StaffRole[] = ["operations", "loan_officer", "credit_manager", "admin"];

export const canReadSupport = (roles: readonly Role[]) => hasAny(roles, SUPPORT_READERS);
export const canAnswerSupport = (roles: readonly Role[]) => hasAny(roles, SUPPORT_RESPONDERS);

export const SUPPORT_STATUSES = ["open", "answered", "closed"] as const satisfies readonly SupportTicketStatus[];

export const CATEGORY_LABELS: Record<SupportCategory, string> = {
  loan: "Loan",
  repayment: "Repayment",
  payout: "Payout",
  account: "Account",
  id_check: "ID check",
  other: "Other",
};

/** Contract limit for a message body (after trimming). */
export const MAX_MESSAGE = 2000;

/** How often an open conversation asks for new messages (the contract polls for now). */
export const THREAD_POLL_MS = 5_000;
/** How often the inbox list refreshes quietly. */
export const INBOX_POLL_MS = 20_000;

const enc = encodeURIComponent;

function post(body: unknown, idempotencyKey: string): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey }, body: JSON.stringify(body) };
}

/** One page of conversations, newest activity first; a null `status` lists every status. */
export function listTickets(status: SupportTicketStatus | null, cursor?: string | null, limit = 20): Promise<ApiResult<StaffSupportTicketPage>> {
  const query = new URLSearchParams(status ? { status, limit: String(limit) } : { limit: String(limit) });
  if (cursor) query.set("cursor", cursor);
  return request(`/api/support/tickets?${query}`);
}

export function getTicket(id: string): Promise<ApiResult<StaffSupportTicketDetail>> {
  return request(`/api/support/tickets/${enc(id)}`);
}

export function postReply(id: string, body: string, idempotencyKey: string): Promise<ApiResult<SupportMessage>> {
  return request(`/api/support/tickets/${enc(id)}/messages`, post({ body }, idempotencyKey));
}

export function changeStatus(id: string, status: SupportTicketStatus, idempotencyKey: string): Promise<ApiResult<StaffSupportTicket>> {
  return request(`/api/support/tickets/${enc(id)}/status`, post({ status }, idempotencyKey));
}

/** Merges a fresh message list into what is shown, oldest first, without duplicates. */
export function mergeMessages(current: readonly SupportMessage[], incoming: readonly SupportMessage[]): SupportMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
}

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit", hour12: false });
const kampalaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" });

/** "14:05" in Kampala time, for a chat bubble. */
export function timeOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : clock.format(d);
}

/** "2026-11-12": the Kampala calendar day, to group a thread by day. */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : kampalaDay.format(d);
}

/** A thread's day separator: "Today", "Yesterday" or "11 Nov 2026" (Kampala days). */
export function dayLabel(key: string, now: Date): string {
  if (key === dayKey(now.toISOString())) return "Today";
  if (key === dayKey(new Date(now.getTime() - 86_400_000).toISOString())) return "Yesterday";
  return formatIsoDate(key);
}

/** "now", "5 min", "3 h", "2 d" since an instant; for list rows. */
export function ago(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (Number.isNaN(minutes)) return "";
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}
