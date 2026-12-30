"use client";

import type { CustomerSummary, IdentityReview } from "@lendwise/api-types";
import { useEffect, useMemo, useState } from "react";

import { useMe } from "@/components/shell/MeContext";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Drawer } from "@/components/ui/Drawer";
import { Icon } from "@/components/ui/Icon";
import { Button, PageHeading, Person, Skeleton, StatusPill, Tabs, type Pill } from "@/components/ui/kit";
import { alertDone, working } from "@/lib/alerts";
import { decideIdentity, getIdentityReview, identityDocumentUrl } from "@/lib/client-api";
import { DOCUMENT_LABELS, REJECT_CODES, VERIFY_CODE, reasonLabel } from "@/lib/identity";
import { newIdempotencyKey } from "@/lib/idempotency";
import { dayText, phoneText } from "@/lib/money";
import { can } from "@/lib/roles";

import { customerRef, useAllCustomers } from "./data";

type Stage = "processing" | "verified" | "incomplete";
const stageOf = (c: CustomerSummary): Stage => (c.identity_status === "verified" ? "verified" : c.identity_status === "pending" ? "processing" : "incomplete");
const stagePill = (s: Stage): Pill =>
  s === "verified" ? { label: "Verified", tone: "green" } : s === "processing" ? { label: "Processing", tone: "amber" } : { label: "Not completed", tone: "grey" };

function IdPhoto({ src, label }: { src: string; label: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="grid gap-1.5">
      {failed ? (
        <span className="flex aspect-[16/10] w-full items-center justify-center rounded-xl bg-canvas px-2 text-center text-[11px] text-ink-2">Photo not available</span>
      ) : (
        <a href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-[#e7e5ed] bg-canvas p-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- private, session-bound image */}
          <img src={src} alt={label} onError={() => setFailed(true)} className="aspect-[16/10] w-full object-contain transition-transform hover:scale-105" />
        </a>
      )}
      <figcaption className="text-xs text-ink-2">{label}</figcaption>
    </figure>
  );
}

/** The ID record behind a "View": photos, details and the outcome. */
function IdentityDrawer({ c, onClose, onDecided }: { c: CustomerSummary; onClose: () => void; onDecided: () => void }) {
  const me = useMe();
  const [r, setR] = useState<IdentityReview | null | "error">(null);
  const [reject, setReject] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(() => newIdempotencyKey("identity"));
  useEffect(() => {
    void getIdentityReview(c.id).then((x) => setR(x.ok ? x.data : "error"));
  }, [c.id]);
  const canDecide = can(me.roles, "decideIdentity") && r && r !== "error" && r.status === "pending";

  async function decide(outcome: "verify" | "reject") {
    const reason = outcome === "verify" ? VERIFY_CODE : code;
    if (!reason) return setError("Choose a reason.");
    setBusy(true);
    setError(null);
    const x = await working(outcome === "verify" ? "Verifying identity…" : "Rejecting identity…", () => decideIdentity(c.id, { outcome, reason_code: reason, note: "" }, key));
    setBusy(false);
    if (!x.ok) return setError(x.message);
    setR(x.data);
    onDecided();
    void alertDone(outcome === "verify" ? "Identity verified" : "Identity rejected", outcome === "verify" ? "The customer can now ask for a loan." : "The customer will be told the reason.");
  }

  return (
    <Drawer
      title="Identity record"
      subtitle={customerRef(c.id)}
      onClose={onClose}
      footer={
        canDecide ? (
          <div className="grid gap-3">
            {error ? (
              <p role="alert" className="text-xs text-red">
                {error}
              </p>
            ) : null}
            {reject ? (
              <div className="grid gap-2">
                {REJECT_CODES.map((x) => (
                  <label key={x.code} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm text-ink has-[:checked]:border-brand">
                    <input type="radio" name="id-reason" checked={code === x.code} onChange={() => setCode(x.code)} className="size-[18px] accent-brand" />
                    {x.label}
                  </label>
                ))}
              </div>
            ) : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
              {reject ? (
                <>
                  <Button variant="outline" onClick={() => setReject(false)} disabled={busy}>
                    Back
                  </Button>
                  <Button variant="danger" onClick={() => void decide("reject")} disabled={busy}>
                    Confirm rejection
                  </Button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => setReject(true)} className="h-12 rounded-xl border border-red text-sm font-medium text-red hover:bg-red-bg">
                    Reject
                  </button>
                  <Button onClick={() => void decide("verify")} disabled={busy}>
                    Verify
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Person name={c.full_name ?? "Name not given yet"} detail={phoneText(c.phone)} />
        <StatusPill status={stagePill(r && r !== "error" ? stageOf({ ...c, identity_status: r.status }) : stageOf(c))} />
      </div>
      {r === null ? <Skeleton className="mt-6 h-40 w-full" /> : null}
      {r === "error" ? <p className="mt-6 text-sm text-ink-2">This customer has not sent their ID yet.</p> : null}
      {r && r !== "error" ? (
        <>
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {r.documents
              .filter((d) => d.kind === "id_front" || d.kind === "id_back" || d.kind === "selfie")
              .map((d) => (
                <IdPhoto key={d.kind} src={identityDocumentUrl(c.id, d.kind)} label={DOCUMENT_LABELS[d.kind]} />
              ))}
          </div>
          <dl className="mt-6 grid gap-4 text-sm">
            {(
              [
                ["Name on account", r.full_name ?? "—"],
                ["NIN", r.nin ?? "—"],
                ["Card number", r.card_number ?? "—"],
                ["Date of birth", dayText(r.date_of_birth)],
                ["Received", dayText(r.submitted_at)],
                ["Outcome", r.decided_at ? `${reasonLabel(r.reason_code)} · ${dayText(r.decided_at)}` : "Processing"],
              ] as [string, string][]
            ).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-ink-2">{k}</dt>
                <dd className="text-right text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
    </Drawer>
  );
}

/** Figma "LendWise / Identity verification". */
export function Identity() {
  const { load, fetchAll } = useAllCustomers();
  const [tab, setTab] = useState<"all" | Stage>("all");
  const [open, setOpen] = useState<CustomerSummary | null>(null);
  const items = useMemo(() => (load.kind === "loaded" ? load.items.filter((c) => c.identity_status !== "not_started") : []), [load]);
  const n = (s: Stage) => items.filter((c) => stageOf(c) === s).length;
  const loaded = load.kind === "loaded";
  const columns: Column<CustomerSummary>[] = [
    { id: "customer", header: "Customer", sort: (c) => (c.full_name ?? "").toLowerCase(), cell: (c) => <Person name={c.full_name ?? "Name not given yet"} detail={customerRef(c.id)} /> },
    { id: "phone", header: "Phone number", className: "whitespace-nowrap", cell: (c) => phoneText(c.phone) },
    { id: "date", header: "Date received", sort: (c) => c.created_at, className: "whitespace-nowrap", cell: (c) => dayText(c.created_at) },
    { id: "status", header: "Status", sort: (c) => stageOf(c), cell: (c) => <StatusPill status={stagePill(stageOf(c))} /> },
    {
      id: "action",
      header: "Action",
      className: "w-32",
      cell: (c) => (
        <button
          type="button"
          aria-label={`View ${c.full_name ?? "customer"}`}
          onClick={() => setOpen(c)}
          className="h-9 w-28 rounded-lg bg-lavender-100 text-sm font-medium text-brand hover:bg-lavender-200"
        >
          View
        </button>
      ),
    },
  ];
  return (
    <>
      <PageHeading title="Identity verification" description="Monitor automatic identity checks and view verification results." />
      <section aria-label="Verification at a glance" className="mb-8 grid gap-6 xl:grid-cols-[648fr_360fr]">
        <div className="lw-rise flex min-h-[176px] flex-col rounded-3xl bg-[#fff4dc] p-6 text-[#8a5a00]">
          <p className="flex items-center gap-3 text-base font-semibold text-ink">
            <Icon name="security-user" className="text-ink" />
            Automatic identity verification
          </p>
          <p className="mt-4 text-2xl font-semibold leading-tight sm:text-[32px]">{loaded ? `${n("processing")} ${n("processing") === 1 ? "check" : "checks"} processing` : "…"}</p>
          <p className="mt-auto pt-4 text-sm text-ink">Identity checks run automatically. Staff can view outcomes.</p>
        </div>
        <div className="rounded-3xl bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Verification outcomes</h2>
          <dl className="mt-4 grid gap-4">
            <div className="flex items-center justify-between">
              <dt className="text-sm text-ink">Verified</dt>
              <dd className="text-2xl font-semibold text-green">{loaded ? n("verified") : "…"}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-sm text-ink">Failed / incomplete</dt>
              <dd className="text-2xl font-semibold text-red">{loaded ? n("incomplete") : "…"}</dd>
            </div>
          </dl>
        </div>
      </section>
      <DataTable<CustomerSummary>
        label="Verification records"
        noun={["verification record", "verification records"]}
        columns={columns}
        rows={tab === "all" ? items : items.filter((c) => stageOf(c) === tab)}
        rowKey={(c) => c.id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchAll()}
        tabs={
          <Tabs
            label="Verification lists"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "all", label: "All records" },
              { value: "processing", label: "Processing" },
              { value: "verified", label: "Verified" },
              { value: "incomplete", label: "Not completed" },
            ]}
          />
        }
        search={{ placeholder: "Search name or customer ID...", text: (c) => `${c.full_name ?? ""} ${customerRef(c.id)} ${c.phone ?? ""}` }}
        dates={{ title: "Date received", get: (c) => c.created_at }}
        filter={{
          title: "Verification status",
          description: "Find the records you're looking for.",
          get: (c) => stagePill(stageOf(c)).label,
          options: [
            { value: "Processing", label: "Processing", icon: "clock" },
            { value: "Verified", label: "Verified", icon: "verify" },
            { value: "Not completed", label: "Not completed", icon: "close-circle" },
          ],
        }}
        empty={{ icon: "security-user", title: "No verification records", description: "Identity checks appear here once customers send their ID." }}
      />
      {open ? <IdentityDrawer c={open} onClose={() => setOpen(null)} onDecided={() => void fetchAll()} /> : null}
    </>
  );
}
