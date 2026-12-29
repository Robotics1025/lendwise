"use client";

import type { CustomerSummary } from "@lendwise/api-types";
import { useEffect, useMemo, useState } from "react";

import { useMe } from "@/components/shell/MeContext";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Icon } from "@/components/ui/Icon";
import { Button, PageHeading, Person, StatusPill, Tabs, type Pill } from "@/components/ui/kit";
import { Modal } from "@/components/ui/Modal";
import { alertDone, toast } from "@/lib/alerts";
import { listApplications } from "@/lib/client-api";
import { phoneText } from "@/lib/money";
import { listActivationFollowUps, recordActivationFollowUp, type ActivationOutcome } from "@/lib/servicing-api";
import { can } from "@/lib/roles";

import { customerRef, useAllCustomers } from "./data";

/** Contact outcomes, stored by the API so every staff member sees the same status. Opt-outs hide the Follow up button. */
type Outcome = ActivationOutcome;
const OUTCOMES: { value: Outcome; label: string }[] = [
  { value: "contacted", label: "Contacted" },
  { value: "no_answer", label: "No answer" },
  { value: "needs_help", label: "Needs onboarding assistance" },
  { value: "declined", label: "Not interested / opt out" },
];
type Stage = "not_contacted" | "contacted" | "declined";
const stageOf = (o: Outcome | undefined): Stage => (!o || o === "no_answer" ? "not_contacted" : o === "declined" ? "declined" : "contacted");
const stagePill = (s: Stage): Pill => (s === "contacted" ? { label: "Contacted", tone: "green" } : s === "declined" ? { label: "Declined", tone: "grey" } : { label: "Not contacted", tone: "amber" });
const DAY = 86_400_000;
const daysSince = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY));

/** Figma "Customers / Follow-up overlay". */
function FollowUp({ c, onClose, onSave }: { c: CustomerSummary; onClose: () => void; onSave: (o: Outcome) => void }) {
  const [value, setValue] = useState<Outcome | "">("");
  const [copied, setCopied] = useState(false);
  return (
    <Modal title="Follow up" description={`${c.full_name ?? "Customer"} · ${customerRef(c.id)}`} onClose={onClose} width={480}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-ink-2">Registered phone number</p>
          <p className="mt-2 text-xl font-semibold text-ink">{phoneText(c.phone)}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (c.phone)
              void navigator.clipboard?.writeText(c.phone).then(() => {
                setCopied(true);
                void toast("Phone number copied");
              });
          }}
          className="h-9 rounded-lg bg-lavender-100 px-4 text-xs font-medium text-brand hover:bg-lavender-200"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <fieldset className="mt-6">
        <legend className="text-sm font-semibold text-ink">Contact outcome</legend>
        <div className="mt-3 grid gap-3">
          {OUTCOMES.map((o) => (
            <label key={o.value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm text-ink has-[:checked]:border-brand">
              <input type="radio" name="outcome" checked={value === o.value} onChange={() => setValue(o.value)} className="size-[18px] accent-brand" />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <Button className="mt-4 w-full disabled:bg-lavender-300 disabled:opacity-100" disabled={!value} onClick={() => value && onSave(value)}>
        Save outcome
      </Button>
    </Modal>
  );
}

/** Figma "LendWise / Customer activation": customers who joined 3+ days ago and never asked for a loan. */
export function Activation() {
  const me = useMe();
  const acts = can(me.roles, "followUps");
  const { load, fetchAll } = useAllCustomers();
  const [applied, setApplied] = useState<Set<string> | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [tab, setTab] = useState<"all" | Stage>("all");
  const [open, setOpen] = useState<CustomerSummary | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    void listActivationFollowUps().then((r) => {
      if (r.ok) setOutcomes(Object.fromEntries(r.data.items.map((f) => [f.customer_id, f.outcome])));
    });
    void (async () => {
      const ids = new Set<string>();
      let cursor: string | null = null;
      for (let i = 0; i < 20; i++) {
        const r = await listApplications({ limit: 100, cursor });
        if (!r.ok) break;
        r.data.items.forEach((a) => ids.add(a.borrower_id));
        cursor = r.data.next_cursor;
        if (!cursor) break;
      }
      setApplied(ids);
    })();
  }, []);

  const customers = useMemo(() => (load.kind === "loaded" ? load.items : []), [load]);
  const eligible = useMemo(() => (applied ? customers.filter((c) => !applied.has(c.id) && daysSince(c.created_at, now) >= 3) : []), [customers, applied, now]);
  const requested = applied ? customers.filter((c) => applied.has(c.id)).length : null;
  const count = (s: Stage) => eligible.filter((c) => stageOf(outcomes[c.id]) === s).length;
  const ready = load.kind === "loaded" && applied !== null;

  async function save(c: CustomerSummary, o: Outcome) {
    const r = await recordActivationFollowUp(c.id, o);
    if (!r.ok) {
      void alertDone("Could not save", r.message, "error");
      return;
    }
    setOutcomes((prev) => ({ ...prev, [c.id]: r.data.outcome }));
    setOpen(null);
    void toast("Outcome saved");
  }

  const columns: Column<CustomerSummary>[] = [
    { id: "customer", header: "Customer", sort: (c) => (c.full_name ?? "").toLowerCase(), cell: (c) => <Person name={c.full_name ?? "Name not given yet"} detail={customerRef(c.id)} /> },
    { id: "phone", header: "Phone number", className: "whitespace-nowrap", cell: (c) => phoneText(c.phone) },
    { id: "joined", header: "Joined ago", sort: (c) => c.created_at, className: "whitespace-nowrap", cell: (c) => `${daysSince(c.created_at, now)} days` },
    { id: "status", header: "Contact status", sort: (c) => stageOf(outcomes[c.id]), cell: (c) => <StatusPill status={stagePill(stageOf(outcomes[c.id]))} /> },
    {
      id: "action",
      header: "Action",
      className: "w-36",
      cell: (c) =>
        acts && stageOf(outcomes[c.id]) !== "declined" ? (
          <button
            type="button"
            aria-label={`Follow up ${c.full_name ?? "customer"}`}
            onClick={() => setOpen(c)}
            className="flex h-9 w-[116px] items-center justify-center gap-1.5 rounded-lg bg-lavender-100 text-xs font-medium text-brand hover:bg-lavender-200"
          >
            <Icon name="call" className="size-4" />
            Follow up
          </button>
        ) : (
          <span className="text-ink-2">—</span>
        ),
    },
  ];

  return (
    <>
      <PageHeading title="Customer activation" description="Help newly registered customers understand and get started with LendWise." />
      <section aria-label="Activation at a glance" className="mb-8 grid gap-6 xl:grid-cols-[456fr_552fr]">
        <div className="lw-rise flex min-h-[176px] flex-col rounded-3xl bg-brand p-6 text-white">
          <p className="text-sm text-[#e0deff]">Awaiting first loan</p>
          <p className="mt-4 text-2xl font-semibold leading-tight sm:text-[32px]">{ready ? `${eligible.length} ${eligible.length === 1 ? "customer" : "customers"}` : "…"}</p>
          <p className="mt-auto pt-4 text-xs text-[#e0deff]">Joined at least 3 days ago · no loan request</p>
        </div>
        <div className="flex min-h-[176px] flex-col rounded-3xl bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Activation follow-up</h2>
          <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {(
              [
                ["Not contacted", ready ? count("not_contacted") : null],
                ["Contacted", ready ? count("contacted") : null],
                ["First loan requested", requested],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="grid gap-2">
                <dt className="text-xs text-ink-2">{k}</dt>
                <dd className="text-2xl font-semibold text-ink">{v ?? "…"}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-auto pt-4 text-xs text-ink-2">Respect customer preferences and opt-outs.</p>
        </div>
      </section>
      <DataTable<CustomerSummary>
        label="Customers awaiting a first loan"
        noun={["customer", "customers"]}
        columns={columns}
        rows={tab === "all" ? eligible : eligible.filter((c) => stageOf(outcomes[c.id]) === tab)}
        rowKey={(c) => c.id}
        loading={!ready && load.kind !== "error"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchAll()}
        tabs={
          <Tabs
            label="Activation lists"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "all", label: "All eligible" },
              { value: "not_contacted", label: "Not contacted" },
              { value: "contacted", label: "Contacted" },
              { value: "declined", label: "Declined" },
            ]}
          />
        }
        search={{ placeholder: "Search name or phone number...", text: (c) => `${c.full_name ?? ""} ${c.phone ?? ""} ${phoneText(c.phone)} ${customerRef(c.id)}` }}
        dates={{ title: "Registration date", get: (c) => c.created_at }}
        filter={{
          title: "Contact status",
          description: "Find the customers you're looking for.",
          get: (c) => stagePill(stageOf(outcomes[c.id])).label,
          options: [
            { value: "Not contacted", label: "Not contacted", icon: "clock" },
            { value: "Contacted", label: "Contacted", icon: "tick-circle" },
            { value: "Declined", label: "Declined", icon: "close-circle" },
          ],
        }}
        empty={{ icon: "user-add", title: "No customers awaiting a first loan", description: "Customers who joined 3+ days ago without a loan request appear here." }}
      />
      {open ? <FollowUp c={open} onClose={() => setOpen(null)} onSave={(o) => void save(open, o)} /> : null}
    </>
  );
}
