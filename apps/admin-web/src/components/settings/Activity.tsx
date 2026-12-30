"use client";

import type { AuditLogEntry, StaffMember } from "@lendwise/api-types";
import { useCallback, useEffect, useMemo, useState } from "react";

import { customerRef } from "@/components/customers/data";
import { DatePicker, inRange, type DateRange } from "@/components/ui/DatePicker";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/kit";
import { listStaff } from "@/lib/client-api";
import { listAuditLog } from "@/lib/servicing-api";
import { dayKey, timeOf } from "@/lib/support";
import { cn } from "@/lib/utils";

import { SettingsCard, SettingsPage } from "./SettingsShell";

type Category = "all" | "staff" | "identity" | "account";
const CATEGORY_LABELS: Record<Category, string> = { all: "All categories", staff: "Staff accounts", identity: "Identity checks", account: "Customer accounts" };

const LABELS: Record<string, string> = {
  "staff.invited": "Staff member invited",
  "staff.invite_reissued": "Staff invite sent again",
  "staff.password_set": "Staff password set",
  "staff.password_reset": "Staff password reset",
  "staff.signed_in": "Staff signed in",
  "staff.roles_changed": "Staff role changed",
  "staff.deactivated": "Staff account deactivated",
  "staff.reactivated": "Staff account reactivated",
  "identity.details_saved": "ID details saved",
  "identity.document_uploaded": "ID photo uploaded",
  "identity.document_viewed": "ID photo viewed",
  "identity.submitted": "ID sent for checking",
  "identity.nin_in_use": "NIN already in use",
  "identity.verified": "Identity verified",
  "identity.rejected": "Identity rejected",
  "account.avatar_updated": "Profile picture changed",
  "account.avatar_removed": "Profile picture removed",
  "account.pin_reset": "PIN reset",
  "auth.pin_reset": "PIN reset",
};
const label = (a: string) =>
  (LABELS[a] ?? a.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase())).replace(/\bPin\b/g, "PIN");
const categoryOf = (e: AuditLogEntry, staff: Record<string, string>): Category => {
  if (e.action.startsWith("staff.")) return "staff";
  if (e.action.startsWith("identity.")) return "identity";
  if ((e.action === "account.avatar_updated" || e.action === "account.avatar_removed") && e.actor_id in staff) return "staff";
  return "account";
};
const DETAIL_LABELS: Record<string, string> = {
  id_front: "ID front",
  id_back: "ID back",
  selfie: "Selfie",
};
function detailSummary(e: AuditLogEntry, staff: Record<string, string>): string {
  const parts: string[] = [];
  if (e.account_id && e.account_id !== e.actor_id && !(e.account_id in staff)) parts.push(customerRef(e.account_id));
  const d = e.detail ?? {};
  if (d.kind) parts.push(DETAIL_LABELS[d.kind] ?? d.kind.replace(/_/g, " "));
  if (d.from && d.to) parts.push(`${d.from} → ${d.to}`);
  else if (d.roles) parts.push(`Roles: ${d.roles}`);
  if (d.reason_code) parts.push(d.reason_code.replace(/_/g, " "));
  return parts.join(" · ");
}
const iconOf = (a: string): IconName => (a.includes("verified") || a.includes("signed_in") ? "tick-circle" : a.startsWith("identity.") ? "verify" : a.startsWith("staff.") ? "user-add" : "edit-2");
const longDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", day: "numeric", month: "long", year: "numeric" });

/** Figma "LendWise / Settings / Activity history": the audit log, newest first. */
export function Activity() {
  const [items, setItems] = useState<AuditLogEntry[] | null | "error">(null);
  const [next, setNext] = useState<string | null>(null);
  const [staff, setStaff] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [range, setRange] = useState<DateRange | null>(null);
  const [category, setCategory] = useState<Category>("all");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (cursor: string | null) => {
    setBusy(true);
    const r = await listAuditLog({ cursor, limit: 100 });
    setBusy(false);
    if (!r.ok) return setItems((x) => (Array.isArray(x) ? x : "error"));
    setItems((x) => [...(Array.isArray(x) && cursor ? x : []), ...r.data.items]);
    setNext(r.data.next_cursor);
  }, []);
  useEffect(() => {
    void load(null);
    void listStaff().then((r) => r.ok && setStaff(Object.fromEntries(r.data.items.map((m: StaffMember) => [m.id, m.full_name]))));
  }, [load]);

  const who = (e: AuditLogEntry) => {
    if (staff[e.actor_id]) return staff[e.actor_id];
    if (e.actor_id === "cli") return "Command line";
    if (e.actor_id.startsWith("verifier:")) return "Automatic check";
    if (e.actor_id === e.account_id) return "Customer";
    return "Staff member";
  };
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (Array.isArray(items) ? items : []).filter(
      (e) =>
        (category === "all" || categoryOf(e, staff) === category) &&
        (!range || inRange(e.occurred_at, range)) &&
        (!q || `${label(e.action)} ${who(e)} ${detailSummary(e, staff)} ${e.account_id}`.toLowerCase().includes(q)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `who` reads `staff`
  }, [items, query, range, category, staff]);
  const filtered = !!query || !!range || category !== "all";

  let lastDay = "";
  return (
    <SettingsPage title="Activity history" description="Monitor recorded staff and account actions.">
      <SettingsCard>
        <div className="flex flex-wrap gap-3">
          <label className="flex h-12 w-full max-w-[320px] items-center gap-2.5 rounded-xl border border-line px-4 focus-within:border-brand">
            <Icon name="search-normal" className="size-5 text-ink" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search staff or action"
              aria-label="Search activity"
              className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-2 outline-none focus:outline-none focus-visible:outline-none"
            />
          </label>
          <DatePicker title="Activity date" value={range} onChange={setRange} />
          <select value={category} onChange={(e) => setCategory(e.target.value as Category)} aria-label="Category" className="h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink">
            {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
        {items === null ? <Skeleton className="mt-6 h-40 w-full" /> : null}
        {items === "error" ? <p className="mt-6 text-sm text-ink-2">Couldn&apos;t load activity. Refresh to try again.</p> : null}
        {Array.isArray(items) && list.length === 0 ? (
          <div className="grid justify-items-center gap-3 py-12 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-lavender-100">
              <Icon name="activity" className="text-brand" />
            </span>
            <p className="text-base font-semibold text-ink">{filtered ? "Nothing matches" : "No activity yet"}</p>
            <p className="text-xs text-ink-2">{filtered ? "Try other filters." : "Recorded staff actions will appear here."}</p>
          </div>
        ) : null}
        <ol className="mt-2">
          {list.map((e) => {
            const day = dayKey(e.occurred_at);
            const sep = day !== lastDay;
            lastDay = day;
            return (
              <li key={e.id}>
                {sep ? <p className="pb-3 pt-6 text-sm font-medium text-ink">{longDay.format(new Date(e.occurred_at))}</p> : null}
                <div className="flex items-center gap-4 py-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-lavender-100">
                    <Icon name={iconOf(e.action)} className="text-brand" />
                  </span>
                  <div>
                    <p className="text-base font-medium text-ink">{label(e.action)}</p>
                    <p className="mt-1 text-sm text-ink-2">
                      {who(e)}
                      {detailSummary(e, staff) ? ` · ${detailSummary(e, staff)}` : ""} · {timeOf(e.occurred_at)}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {Array.isArray(items) ? (
            <p className="mr-auto text-xs text-ink-2">
              Showing {list.length}
              {next && !filtered ? "+" : ""} {list.length === 1 ? "event" : "events"}
            </p>
          ) : null}
          {filtered ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setRange(null);
                setCategory("all");
              }}
              className="h-11 rounded-xl border border-line px-3 text-sm text-ink hover:bg-canvas"
            >
              Clear filters
            </button>
          ) : null}
          {next ? (
            <button type="button" disabled={busy} onClick={() => void load(next)} className={cn("h-11 rounded-xl px-3 text-sm font-medium text-brand", busy && "opacity-50")}>
              {busy ? "Loading…" : "Load older activity"}
            </button>
          ) : null}
        </div>
      </SettingsCard>
    </SettingsPage>
  );
}
