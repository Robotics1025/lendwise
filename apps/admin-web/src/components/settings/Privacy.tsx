"use client";

import type { StaffDataRequest } from "@lendwise/api-types";
import { useCallback, useEffect, useState } from "react";

import { useMe } from "@/components/shell/MeContext";
import { useBorrowerNames } from "@/components/useBorrowerNames";
import { Icon } from "@/components/ui/Icon";
import { Button, Skeleton } from "@/components/ui/kit";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/lib/alerts";
import { newIdempotencyKey } from "@/lib/idempotency";
import { dayText } from "@/lib/money";
import { hasAny } from "@/lib/roles";
import { shortId } from "@/lib/servicing";
import { decideDataRequest, listDataRequests } from "@/lib/servicing-api";
import { cn } from "@/lib/utils";

import { SettingsCard, SettingsPage } from "./SettingsShell";

const KIND: Record<StaffDataRequest["kind"], string> = { access: "Access request", deletion: "Deletion request", correction: "Correction request", withdraw_consent: "Consent withdrawal" };
const reqRef = (id: string) => `PR-${shortId(id).toUpperCase()}`;
const statusText = (r: StaffDataRequest) => (r.status === "completed" ? "Completed" : r.status === "refused" ? "Refused" : r.overdue ? "Overdue" : "Pending");

function RequestDialog({ r, name, canDecide, onClose, onDone }: { r: StaffDataRequest; name: string; canDecide: boolean; onClose: () => void; onDone: () => void }) {
  const [outcome, setOutcome] = useState<"completed" | "refused" | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(() => newIdempotencyKey("privacy"));
  const open = r.status === "received";
  async function save() {
    if (!outcome || !note.trim()) return setError("Choose an outcome and write a note for the customer.");
    setBusy(true);
    setError(null);
    const x = await decideDataRequest(r.id, { outcome, note: note.trim() }, key);
    setBusy(false);
    if (!x.ok) return setError(x.message);
    onDone();
    void toast("Request closed");
  }
  return (
    <Modal title={KIND[r.kind]} description={`${name} · ${reqRef(r.id)}`} onClose={onClose} width={520}>
      <dl className="grid gap-3 text-sm">
        {(
          [
            ["Received", dayText(r.created_at)],
            ["Due by", dayText(r.due_at)],
            ["Status", statusText(r)],
            ["Customer's message", r.details || "—"],
            ...(r.note ? [["Our reply", r.note] as [string, string]] : []),
            ...(r.retention_notice ? [["Kept records", r.retention_notice] as [string, string]] : []),
          ] as [string, string][]
        ).map(([k, v]) => (
          <div key={k} className="flex flex-wrap justify-between gap-x-6 gap-y-1">
            <dt className="shrink-0 text-ink-2">{k}</dt>
            <dd className="text-right text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {open && canDecide ? (
        <div className="mt-6 grid gap-3 border-t border-line pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(["completed", "refused"] as const).map((o) => (
              <label key={o} className="flex h-11 cursor-pointer items-center gap-3 rounded-lg border border-line px-3 text-sm text-ink has-[:checked]:border-brand">
                <input type="radio" name="outcome" checked={outcome === o} onChange={() => setOutcome(o)} className="size-[18px] accent-brand" />
                {o === "completed" ? "Completed" : "Refused"}
              </label>
            ))}
          </div>
          <label className="grid gap-2">
            <span className="text-sm font-medium text-ink">Note to the customer</span>
            <textarea
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="rounded-xl border border-line p-3 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </label>
          {error ? (
            <p role="alert" className="text-xs text-red">
              {error}
            </p>
          ) : null}
          <Button onClick={() => void save()} disabled={busy}>
            {busy ? "Saving…" : "Close request"}
          </Button>
        </div>
      ) : null}
    </Modal>
  );
}

/** Figma "LendWise / Settings / Privacy". */
export function Privacy() {
  const me = useMe();
  const canDecide = hasAny(me.roles, ["admin"]);
  const [items, setItems] = useState<StaffDataRequest[] | null | "error">(null);
  const [open, setOpen] = useState<StaffDataRequest | null>(null);
  const fetchAll = useCallback(async () => {
    const r = await listDataRequests();
    setItems(r.ok ? r.data : "error");
  }, []);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);
  const list = Array.isArray(items) ? items : [];
  const names = useBorrowerNames(list.map((r) => r.borrower_id));
  return (
    <SettingsPage title="Privacy" description="Manage customer personal data requests.">
      <SettingsCard>
        <h2 className="text-base font-medium text-ink">Customer data requests</h2>
        {items === null ? <Skeleton className="mt-4 h-32 w-full" /> : null}
        {items === "error" ? <p className="mt-4 text-sm text-ink-2">Couldn&apos;t load requests. Refresh to try again.</p> : null}
        {Array.isArray(items) && list.length === 0 ? (
          <div className="grid justify-items-center gap-3 py-12 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-lavender-100">
              <Icon name="security-user" className="text-brand" />
            </span>
            <p className="text-base font-semibold text-ink">No data requests</p>
            <p className="text-xs text-ink-2">Customer access, correction and deletion requests appear here.</p>
          </div>
        ) : null}
        <ul className="divide-y divide-line">
          {list.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-4 py-6 sm:flex-nowrap">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-lavender-100">
                <Icon name="security-user" className="text-brand" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-base font-medium text-ink">{names[r.borrower_id] ?? "Customer"}</p>
                <p className="mt-1 text-xs text-ink-2">
                  {KIND[r.kind]} · {reqRef(r.id)}
                </p>
              </div>
              <span className={cn("shrink-0 whitespace-nowrap rounded-full px-3 py-2 text-xs", r.overdue && r.status === "received" ? "bg-red-bg text-red" : "bg-canvas text-ink-2")}>{statusText(r)}</span>
              <button type="button" onClick={() => setOpen(r)} className="h-11 w-[92px] shrink-0 rounded-xl border border-line text-sm text-ink hover:bg-canvas">
                View
              </button>
            </li>
          ))}
        </ul>
      </SettingsCard>
      {open ? (
        <RequestDialog
          r={open}
          name={names[open.borrower_id] ?? "Customer"}
          canDecide={canDecide}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            void fetchAll();
          }}
        />
      ) : null}
    </SettingsPage>
  );
}
