"use client";

import { CalendarClock, Handshake, MessageSquare, NotebookPen, Phone, Plus, UserCheck, UserMinus, Footprints } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { StatusBadge, type StatusTone } from "@/components/app/StatusBadge";
import { useMe } from "@/components/shell/MeContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatDay, money } from "@/lib/format";
import { newIdempotencyKey } from "@/lib/idempotency";
import { hasAny } from "@/lib/roles";
import {
  assignLoan,
  getFollowUps,
  recordFollowUp,
  type FollowUpChannel,
  type FollowUpOutcome,
  type FollowUpReason,
  type FollowUpView,
  type LoanFollowUpView,
  type PromiseView,
} from "@/lib/servicing-api";
import { cn } from "@/lib/utils";

/** Mirrors `WRITERS` in servicing.application.follow_ups (the backend still checks). */
export const FOLLOW_UP_WRITERS = ["loan_officer", "credit_manager", "operations"] as const;

export const CHANNEL_WORDS: Record<FollowUpChannel, string> = { call: "Call", sms: "SMS", visit: "Visit", note: "Note" };
const CHANNEL_ICON: Record<FollowUpChannel, ReactNode> = {
  call: <Phone />,
  sms: <MessageSquare />,
  visit: <Footprints />,
  note: <NotebookPen />,
};
export const OUTCOME_WORDS: Record<FollowUpOutcome, string> = {
  reached: "Reached",
  no_answer: "No answer",
  wrong_number: "Wrong number",
  phone_off: "Phone off",
};
export const REASON_WORDS: Record<FollowUpReason, string> = {
  no_money: "No money now",
  waiting_for_income: "Waiting for income",
  forgot: "Forgot",
  sick_or_emergency: "Sick or emergency",
  payment_problem: "Problem paying",
  disputes_loan: "Disagrees with the loan",
  refuses: "Refuses to pay",
  other: "Other",
};
const PROMISE: Record<PromiseView["state"], { label: string; tone: StatusTone }> = {
  waiting: { label: "Promise waiting", tone: "info" },
  kept: { label: "Promise kept", tone: "success" },
  broken: { label: "Promise broken", tone: "danger" },
};

export function promiseBadge(p: PromiseView) {
  return <StatusBadge tone={PROMISE[p.state].tone} label={PROMISE[p.state].label} />;
}

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; data: LoanFollowUpView };

/**
 * Collections follow-up for one loan (ADR 0031): who is on it, the newest promise to pay, and
 * every call, SMS, visit or note, newest first. Staff who chase can add one and take the loan.
 * `limit` shows only the newest few (the side panel); the full loan page shows all.
 */
export function FollowUpPanel({ loanId, currency, limit }: { loanId: string; currency: string; limit?: number }) {
  const me = useMe();
  const mayWrite = hasAny(me.roles, FOLLOW_UP_WRITERS);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    const r = await getFollowUps(loanId);
    setLoad(r.ok ? { kind: "loaded", data: r.data } : { kind: "error", error: r });
  }, [loanId]);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  async function take(mine: boolean) {
    setBusy(true);
    setProblem(null);
    const r = await assignLoan(loanId, mine ? me.id : null, null, newIdempotencyKey("assign"));
    setBusy(false);
    if (r.ok) setLoad({ kind: "loaded", data: r.data });
    else setProblem(r.message);
  }

  if (load.kind === "loading") {
    return (
      <div role="status" className="grid gap-2">
        <span className="sr-only">Loading follow-ups</span>
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
      </div>
    );
  }
  if (load.kind === "error") {
    return <p className="text-sm text-muted-foreground">Couldn&apos;t load follow-ups. {load.error.message}</p>;
  }

  const { assignee, promise, items } = load.data;
  const shown = limit ? items.slice(0, limit) : items;
  const mineNow = assignee?.staff_id === me.id;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3.5 py-2.5 text-sm">
        <span className="flex items-center gap-2 text-foreground">
          <UserCheck aria-hidden="true" className="size-4 text-muted-foreground" />
          {assignee ? (
            <>
              <span className="text-muted-foreground">Followed up by</span>
              <span className="font-semibold">{mineNow ? "you" : (assignee.staff_name ?? assignee.staff_id)}</span>
            </>
          ) : (
            <span className="text-muted-foreground">Nobody is on this loan yet</span>
          )}
        </span>
        {mayWrite ? (
          mineNow ? (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void take(false)}>
              <UserMinus aria-hidden="true" />
              Let go
            </Button>
          ) : (
            <Button size="sm" variant="outline" className="bg-card" disabled={busy} onClick={() => void take(true)}>
              <UserCheck aria-hidden="true" />
              {assignee ? "Take over" : "Take it"}
            </Button>
          )
        ) : null}
      </div>

      {promise ? (
        <div className="grid gap-1 rounded-xl border border-border px-3.5 py-3">
          <span className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Handshake aria-hidden="true" className="size-4" />
              Promised to pay
            </span>
            {promiseBadge(promise)}
          </span>
          <span className="text-base font-semibold text-foreground tabular-nums" data-money>
            {money(promise.amount)} by {formatDay(promise.by)}
          </span>
          <span className="text-xs text-muted-foreground">
            Paid since the promise: <span data-money>{money(promise.paid_since)}</span>
          </span>
        </div>
      ) : null}

      {problem ? (
        <p role="alert" className="text-sm text-status-danger">
          {problem}
        </p>
      ) : null}

      {mayWrite && !adding ? (
        <Button variant="outline" className="justify-self-start bg-card" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          Add follow-up
        </Button>
      ) : null}
      {adding ? (
        <FollowUpForm
          currency={currency}
          onCancel={() => setAdding(false)}
          onSave={async (body) => {
            const r = await recordFollowUp(loanId, body, newIdempotencyKey("follow-up"));
            if (!r.ok) return r.message;
            setLoad({ kind: "loaded", data: r.data });
            setAdding(false);
            return null;
          }}
        />
      ) : null}

      {shown.length ? (
        <ol className="grid gap-2.5" aria-label="Follow-ups">
          {shown.map((f) => (
            <FollowUpItem key={f.id} f={f} />
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">No follow-ups yet. Write down each call, SMS or visit here.</p>
      )}
      {limit && items.length > limit ? <p className="text-xs text-muted-foreground">{items.length - limit} older on the full loan page.</p> : null}
    </div>
  );
}

function FollowUpItem({ f }: { f: FollowUpView }) {
  const head = [CHANNEL_WORDS[f.channel], f.outcome ? OUTCOME_WORDS[f.outcome] : null, f.reason ? REASON_WORDS[f.reason] : null].filter(Boolean).join(" · ");
  return (
    <li className="flex gap-3 text-sm">
      <span aria-hidden="true" className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-3.5">
        {CHANNEL_ICON[f.channel]}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="font-medium text-foreground">{head}</span>
        {f.note ? <span className="break-words text-foreground/90">{f.note}</span> : null}
        {f.promise ? (
          <span className="text-muted-foreground">
            Promised <span data-money>{money(f.promise.amount)}</span> by {formatDay(f.promise.by)}
          </span>
        ) : null}
        <span className="text-xs text-muted-foreground">
          {f.author_name ?? f.author_id} · <time dateTime={f.at}>{formatDateTime(f.at)}</time>
        </span>
      </span>
    </li>
  );
}

type Save = (body: {
  channel: FollowUpChannel;
  outcome: FollowUpOutcome | null;
  reason: FollowUpReason | null;
  note: string;
  promise_amount: string | null;
  promise_by: string | null;
}) => Promise<string | null>;

function Chips<T extends string>({ legend, options, value, onChange }: { legend: string; options: Record<T, string>; value: T | null; onChange: (v: T | null) => void }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-foreground">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(options) as T[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={value === k}
            onClick={() => onChange(value === k ? null : k)}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              value === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
            )}
          >
            {options[k]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function FollowUpForm({ currency, onCancel, onSave }: { currency: string; onCancel: () => void; onSave: Save }) {
  const [channel, setChannel] = useState<FollowUpChannel | null>("call");
  const [outcome, setOutcome] = useState<FollowUpOutcome | null>(null);
  const [reason, setReason] = useState<FollowUpReason | null>(null);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [by, setBy] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const written = channel === "note";
  const reached = outcome === "reached";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!channel) return setError("Choose how you followed up.");
    if (!written && !outcome) return setError("Say whether you reached them.");
    if ((amount === "") !== (by === "")) return setError("A promise needs both an amount and a day.");
    if (amount !== "" && !(Number(amount) > 0)) return setError("The promised amount must be more than zero.");
    if (written && !note.trim()) return setError("Write what happened.");
    setSaving(true);
    const problem = await onSave({
      channel,
      outcome: written ? null : outcome,
      reason: reached ? reason : null,
      note: note.trim(),
      promise_amount: reached && amount !== "" ? amount : null,
      promise_by: reached && by !== "" ? by : null,
    });
    setSaving(false);
    if (problem) setError(problem);
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-4 rounded-xl border border-border bg-muted/30 p-4" aria-label="New follow-up">
      <Chips
        legend="How"
        options={CHANNEL_WORDS}
        value={channel}
        onChange={(v) => {
          setChannel(v);
          if (v === "note") setOutcome(null);
        }}
      />
      {!written ? <Chips legend="Did you reach them?" options={OUTCOME_WORDS} value={outcome} onChange={setOutcome} /> : null}
      {reached ? (
        <>
          <Chips legend="Why haven't they paid?" options={REASON_WORDS} value={reason} onChange={setReason} />
          <fieldset className="grid gap-2">
            <legend className="mb-1.5 flex items-center gap-2 text-sm font-medium text-foreground">
              <CalendarClock aria-hidden="true" className="size-4 text-muted-foreground" />
              Promise to pay (optional)
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="fu-amount">Amount ({currency})</Label>
                <Input id="fu-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 20000" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="fu-by">By</Label>
                <Input id="fu-by" type="date" min={today()} value={by} onChange={(e) => setBy(e.target.value)} />
              </div>
            </div>
          </fieldset>
        </>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor="fu-note">Note</Label>
        <Textarea id="fu-note" maxLength={1000} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What they said, what happens next" />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-status-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save follow-up"}
        </Button>
      </div>
    </form>
  );
}
