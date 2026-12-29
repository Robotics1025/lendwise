"use client";

import type { ActivityItem, ApplicationView, BorrowerLimitView, Customer, ReasonCode } from "@lendwise/api-types";
import { useEffect, useState } from "react";

import { initials } from "@/components/shell/MeContext";
import { Drawer } from "@/components/ui/Drawer";
import { Icon } from "@/components/ui/Icon";
import { Bar, Button, LevelPill, Skeleton, StatusPill, type Pill } from "@/components/ui/kit";
import { Modal } from "@/components/ui/Modal";
import { alertDone, working } from "@/lib/alerts";
import { getActivity, getBorrowerLimit, getCreditCheck, getReasonCodes, submitDecision, type CreditCheckResponse } from "@/lib/client-api";
import { newIdempotencyKey } from "@/lib/idempotency";
import { dayText, fullMoney, phoneText } from "@/lib/money";
import { shortId } from "@/lib/servicing";
import { getCustomer } from "@/lib/servicing-api";
import { ago } from "@/lib/support";

export const appRef = (id: string) => `#${shortId(id).toUpperCase()}`;

const termText = (a: ApplicationView) => `${a.term} ${a.term_unit === "day" ? (a.term === 1 ? "day" : "days") : a.term === 1 ? "month" : "months"}`;

function useApplicant(a: ApplicationView) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [limit, setLimit] = useState<BorrowerLimitView | null>(null);
  useEffect(() => {
    let live = true;
    void getCustomer(a.borrower_id).then((r) => live && r.ok && setCustomer(r.data));
    void getBorrowerLimit(a.borrower_id).then((r) => live && r.ok && setLimit(r.data));
    return () => {
      live = false;
    };
  }, [a.borrower_id]);
  return { customer, limit };
}

function Applicant({ name, level, phone }: { name: string; level: number | null; phone: string | null | undefined }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-lavender-100 text-base font-medium text-brand">{initials(name)}</span>
      <div className="grid min-w-0 flex-1 gap-1">
        <p className="text-base font-semibold text-ink">{name}</p>
        {level ? <LevelPill level={level} /> : null}
      </div>
      <div className="grid shrink-0 gap-1 sm:justify-items-end">
        <p className="text-xs text-ink-2">Phone number</p>
        <p className="text-sm text-ink">{phoneText(phone)}</p>
      </div>
    </div>
  );
}

/** The purple "Requested amount" card with the share of the borrowing limit. */
function AmountCard({ a, limit }: { a: ApplicationView; limit: BorrowerLimitView | null }) {
  const max = limit ? Number(limit.limit) : 0;
  const share = max > 0 ? Math.round((Number(a.amount) / max) * 100) : 0;
  return (
    <div className="mt-4 rounded-2xl bg-brand px-5 py-6 text-white">
      <div className="flex items-start justify-between">
        <p className="text-xs">Requested amount</p>
        <Icon name="wallet-3" className="text-ink" />
      </div>
      <p className="mt-3 break-words text-2xl font-semibold sm:text-[28px]">{fullMoney(a.amount, a.currency)}</p>
      <div className="mt-4 flex justify-between text-xs">
        <span>Borrowing limit</span>
        <span className="text-sm">{limit ? `${share}%` : "—"}</span>
      </div>
      <Bar value={share} label="Share of borrowing limit" className="mt-3 h-1.5" fill="bg-white" track="bg-[#8d8aff]" />
      <div className="mt-3 flex justify-between text-[11px]">
        <span>UGX 0</span>
        <span>{limit ? fullMoney(limit.limit, limit.currency) : "—"}</span>
      </div>
    </div>
  );
}

/** Figma "Applications / Details drawer overlay". */
export function DetailsDrawer({ a, name, status, canReview, onReview, onClose }: { a: ApplicationView; name: string; status: Pill; canReview: boolean; onReview: () => void; onClose: () => void }) {
  const { customer, limit } = useApplicant(a);
  const rows: [string, string][] = [
    ["Loan duration", termText(a)],
    ["Repayment frequency", "Weekly"],
    ["Loan purpose", a.applicant?.purpose || "—"],
    ["Submitted on", dayText(a.submitted_at)],
  ];
  return (
    <Drawer
      title="Application details"
      subtitle={`Application ${appRef(a.id)}`}
      onClose={onClose}
      footer={
        canReview ? (
          <Button className="w-full" onClick={onReview}>
            Review application
          </Button>
        ) : undefined
      }
    >
      <Applicant name={name} level={limit?.level ?? null} phone={a.applicant?.mobile_money_number ?? customer?.mobile_money_number} />
      <AmountCard a={a} limit={limit} />
      <div className="mt-5 flex items-center justify-between border-b border-[#e7e5ed] pb-5">
        <p className="text-sm font-medium text-ink">Application status</p>
        <StatusPill status={status} />
      </div>
      <h3 className="mt-6 text-base font-semibold text-ink">Loan information</h3>
      <dl className="mt-4 grid gap-5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 text-sm">
            <dt className="text-ink-2">{k}</dt>
            <dd className="text-right text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </Drawer>
  );
}

/** Figma "Applications / Activity drawer overlay": the application's events, newest first. */
export function ActivityDrawer({ a, onClose }: { a: ApplicationView; onClose: () => void }) {
  const [items, setItems] = useState<ActivityItem[] | null | "error">(null);
  const [now] = useState(() => new Date());
  useEffect(() => {
    void getActivity(a.id).then((r) => setItems(r.ok ? [...r.data].sort((x, y) => (x.occurred_at < y.occurred_at ? 1 : -1)) : "error"));
  }, [a.id]);
  return (
    <Drawer title="Application activity" subtitle={`Application ${appRef(a.id)}`} onClose={onClose}>
      {items === null ? <Skeleton className="h-24 w-full" /> : null}
      {items === "error" ? <p className="text-sm text-red">Couldn&apos;t load the activity. Close and try again.</p> : null}
      {Array.isArray(items) ? (
        <ol className="relative grid gap-6 border-l border-[#e7e5ed] pl-6">
          {items.map((i, n) => (
            <li key={`${i.occurred_at}-${n}`} className="relative">
              <span className="absolute -left-[31px] top-1 size-3 rounded-full border-2 border-white bg-brand" />
              <p className="text-sm font-medium text-ink">{i.summary}</p>
              <p className="mt-1 text-xs text-ink-2">
                {dayText(i.occurred_at)} · {ago(i.occurred_at, now)}
              </p>
            </li>
          ))}
          {items.length === 0 ? <li className="text-sm text-ink-2">No activity yet.</li> : null}
        </ol>
      ) : null}
    </Drawer>
  );
}

/** Figma "Applications / Review overlay". */
export function ReviewModal({ a, name, onClose, onApprove, onReject }: { a: ApplicationView; name: string; onClose: () => void; onApprove: () => void; onReject: () => void }) {
  const { customer, limit } = useApplicant(a);
  const [credit, setCredit] = useState<CreditCheckResponse | null>(null);
  useEffect(() => {
    void getCreditCheck(a.id).then((r) => r.ok && setCredit(r.data));
  }, [a.id]);
  const info: [string, string][] = [
    ["Loan duration", termText(a)],
    ["Repayment frequency", "Weekly"],
    ["Monthly income", a.applicant ? fullMoney(a.applicant.monthly_income) : "—"],
    ["Existing loan obligations", a.applicant ? fullMoney(a.applicant.existing_loans) : "—"],
    ["Loan purpose", a.applicant?.purpose || "—"],
    ["Submitted on", dayText(a.submitted_at)],
  ];
  const idStatus = customer?.identity.status;
  const check = credit?.check;
  return (
    <Modal title="Review application" description={`Application ${appRef(a.id)}`} onClose={onClose} width={540}>
      <Applicant name={name} level={limit?.level ?? null} phone={a.applicant?.mobile_money_number ?? customer?.mobile_money_number} />
      <AmountCard a={a} limit={limit} />
      <h3 className="mt-6 text-base font-semibold text-ink">Application information</h3>
      <dl className="mt-4 grid grid-cols-1 gap-x-4 gap-y-4 border-b border-[#e7e5ed] pb-4 sm:grid-cols-2">
        {info.map(([k, v]) => (
          <div key={k} className="grid gap-1">
            <dt className="text-xs text-ink-2">{k}</dt>
            <dd className="text-sm font-medium text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <ul className="grid gap-4 border-b border-[#e7e5ed] py-4">
        <li className="flex items-center gap-3">
          <Icon name="verify" className="text-ink" />
          <span className="grid flex-1">
            <span className="text-sm font-medium text-ink">Identity verification</span>
            <span className="text-xs text-ink-2">Customer identity</span>
          </span>
          <span className={idStatus === "verified" ? "text-xs font-medium text-green" : "text-xs text-ink-2"}>{idStatus === "verified" ? "Verified" : idStatus ? "Not verified" : "…"}</span>
        </li>
        <li className="flex items-center gap-3">
          <Icon name="document-text" className="text-ink" />
          <span className="grid flex-1">
            <span className="text-sm font-medium text-ink">Credit assessment</span>
            <span className="text-xs text-ink-2">Credit bureau check</span>
          </span>
          <span className="text-xs text-ink-2">{check ? (check.status === "scored" ? "Checked" : check.status === "no_file" ? "No credit file" : "Unavailable") : "Pending review"}</span>
        </li>
      </ul>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        <button type="button" onClick={onReject} className="h-12 rounded-xl border border-red text-sm font-medium text-red hover:bg-red-bg">
          Reject
        </button>
        <Button onClick={onApprove}>Approve</Button>
      </div>
    </Modal>
  );
}

/** Figma "Applications / Approve confirmation" and "/ Reject confirmation". */
export function ConfirmDecision({
  a,
  name,
  outcome,
  onBack,
  onDone,
}: {
  a: ApplicationView;
  name: string;
  outcome: "approve" | "reject";
  onBack: () => void;
  onDone: (next: ApplicationView) => void;
}) {
  const [codes, setCodes] = useState<ReasonCode[] | null>(null);
  const [reason, setReason] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(() => newIdempotencyKey("decision"));
  useEffect(() => {
    void getReasonCodes().then((r) => setCodes(r.ok ? r.data.filter((c) => c.outcome === outcome) : []));
  }, [outcome]);

  async function confirm() {
    const chosen = outcome === "approve" ? codes?.[0]?.code : reason;
    if (!chosen) return setError(outcome === "approve" ? "No approval reason is set up. Ask an admin." : "Choose a reason.");
    setBusy(true);
    setError(null);
    const r = await working(outcome === "approve" ? "Approving the application…" : "Rejecting the application…", () => submitDecision(a.id, { outcome, reason_codes: [chosen], note: "" }, key));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onDone(r.data);
    void alertDone(
      outcome === "approve" ? "Application approved" : "Application rejected",
      outcome === "approve" ? `${name} will get an offer for ${fullMoney(a.amount, a.currency)}.` : `${name} will be told the reason.`,
    );
  }
  const approve = outcome === "approve";
  return (
    <Modal title={approve ? "Confirm approval" : "Confirm rejection"} description={`${name} · ${appRef(a.id).slice(1)}`} onClose={onBack} width={484}>
      {approve ? (
        <p className="text-sm text-ink">Approve this loan request for {fullMoney(a.amount, a.currency)}?</p>
      ) : (
        <fieldset>
          <legend className="text-sm text-ink">Select the reason for rejecting this request.</legend>
          <div className="mt-4 grid gap-4">
            {codes === null ? <Skeleton className="h-11 w-full" /> : null}
            {codes?.map((c) => (
              <label key={c.code} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm text-ink has-[:checked]:border-brand">
                <input type="radio" name="reason" value={c.code} checked={reason === c.code} onChange={() => setReason(c.code)} className="size-[18px] accent-brand" />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {error ? (
        <p role="alert" className="mt-3 text-xs text-red">
          {error}
        </p>
      ) : null}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        <Button variant="outline" onClick={onBack} disabled={busy}>
          Back
        </Button>
        <Button variant={approve ? "primary" : "danger"} className={approve ? "" : "bg-[#dc3d3d]"} onClick={() => void confirm()} disabled={busy}>
          {busy ? "Saving…" : approve ? "Confirm approval" : "Confirm rejection"}
        </Button>
      </div>
    </Modal>
  );
}
