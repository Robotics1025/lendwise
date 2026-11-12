"use client";

import type { Customer, StaffDataRequest } from "@lendwise/api-types";
import { StatusChip } from "@lendwise/ui";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { getBorrowerLimit, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatDay, humanise, money } from "@/lib/format";
import { reasonLabel } from "@/lib/identity";
import { CAUSE_LABELS } from "@/lib/limits";
import { can } from "@/lib/roles";
import { canReadDataRequests, canReadLoans, methodOf, shortId, type LoanView } from "@/lib/servicing";
import { getCustomer, listDataRequests, listLoans } from "@/lib/servicing-api";

import { IdentityStatusChip } from "../Chips";
import { Icon } from "../Icon";
import { BorrowerLimitPanel, type LimitLoad } from "../limits/BorrowerLimitPanel";
import { Fields } from "../review/Fields";
import { LoanStatusChip, MethodTag } from "../ServicingChips";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";
import { StatBlock, StatBlocks } from "../Stats";
import { Tabs } from "../Tabs";
import { Timeline, newestFirst, type TimelineEvent } from "../Timeline";

type Load<T> = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; data: T } | { kind: "hidden" };

const DATA_REQUEST_KIND: Record<string, string> = {
  access: "Copy of my data",
  deletion: "Delete my data",
  correction: "Correct my data",
  withdraw_consent: "Withdraw consent",
};

/** Mobile money numbers a borrower repaid from, other than the primary, from their loans' payments. */
export function repaymentNumbers(loans: LoanView[], primary: string | null): string[] {
  const seen = new Set<string>();
  for (const l of loans) for (const p of l.payments ?? []) if (p.kind === "repayment" && p.pay_from && p.pay_from !== primary) seen.add(p.pay_from);
  return [...seen];
}

export function customerTimeline(c: Customer, loans: LoanView[], requests: StaffDataRequest[], limit: LimitLoad): TimelineEvent[] {
  const events: TimelineEvent[] = [{ id: "created", at: c.created_at, icon: "user-plus", tone: "info", title: "Account created" }];
  if (c.onboarding_completed_at) events.push({ id: "onboarded", at: c.onboarding_completed_at, icon: "check", tone: "good", title: "Finished onboarding" });
  if (c.last_sign_in_at) events.push({ id: "signin", at: c.last_sign_in_at, icon: "key-round", tone: "info", title: "Last signed in" });
  for (const h of c.identity_history ?? []) {
    events.push({
      id: `id-${h.id}`,
      at: h.occurred_at,
      icon: "id-card",
      tone: /reject/.test(h.action) ? "problem" : /verif/.test(h.action) ? "good" : "info",
      title: humanise(h.action.replace(/^identity\./, "identity ").replace(/\./g, " ")),
      detail: h.detail?.reason_code ? reasonLabel(h.detail.reason_code) : undefined,
    });
  }
  for (const k of c.consents ?? []) {
    events.push({ id: `consent-${k.kind}`, at: k.recorded_at, icon: "file-text", tone: k.granted ? "good" : "pending", title: `${k.granted ? "Gave" : "Refused"} consent: ${humanise(k.kind)}`, detail: `Notice ${k.notice_version}` });
  }
  for (const l of loans) {
    const ref = <span className="font-mono">{shortId(l.id)}</span>;
    events.push({ id: `loan-${l.id}`, at: l.accepted_at, icon: "wallet", tone: "info", title: <>Accepted loan {ref}</>, detail: money(l.principal) });
    if (l.activated_at) events.push({ id: `loan-on-${l.id}`, at: l.activated_at, icon: "send", tone: "good", title: <>Loan {ref} paid out</>, detail: money(l.amount_received) });
    if (l.closed_at) events.push({ id: `loan-off-${l.id}`, at: l.closed_at, icon: "circle-check", tone: "good", title: <>Loan {ref} closed</> });
    for (const p of l.payments ?? []) {
      if (p.kind !== "repayment") continue;
      events.push({
        id: `pay-${p.id}`,
        at: p.created_at,
        icon: methodOf(p) === "card" ? "wallet" : "banknote",
        tone: p.status === "succeeded" ? "good" : p.status === "failed" ? "problem" : "pending",
        title: `Repayment ${p.status}`,
        detail: `${money(p.amount)} by ${methodOf(p) === "card" ? "card" : "mobile money"}`,
      });
    }
  }
  for (const r of requests) {
    events.push({ id: `dr-${r.id}`, at: r.created_at, icon: "file-pen", tone: "info", title: `Data request: ${DATA_REQUEST_KIND[r.kind] ?? r.kind}` });
    if (r.decided_at) events.push({ id: `dr-done-${r.id}`, at: r.decided_at, icon: r.status === "completed" ? "circle-check" : "circle-x", tone: r.status === "completed" ? "good" : "problem", title: `Data request ${r.status}`, detail: r.note ?? undefined });
  }
  if (limit.kind === "loaded") {
    (limit.limit.history ?? []).forEach((h, i) =>
      events.push({ id: `limit-${i}-${h.at}`, at: h.at, icon: "trending-up", tone: h.cause === "demotion" || h.cause === "hold" ? "pending" : "good", title: `Limit ${money(h.from_limit)} → ${money(h.to_limit)}`, detail: CAUSE_LABELS[h.cause] ?? h.cause }),
    );
  }
  return newestFirst(events);
}

/** Customer 360 (staff): identity, contact, payment methods, limit, loans, data requests, timeline. */
export function CustomerProfile({ customerId }: { customerId: string }) {
  const me = useMe();
  const showLimit = can(me.roles, "borrowerLimits");
  const showRequests = canReadDataRequests(me.roles);
  const showLoans = canReadLoans(me.roles);
  const [load, setLoad] = useState<Load<Customer>>({ kind: "loading" });
  const [loans, setLoans] = useState<Load<LoanView[]>>(showLoans ? { kind: "loading" } : { kind: "hidden" });
  const [requests, setRequests] = useState<Load<StaffDataRequest[]>>(showRequests ? { kind: "loading" } : { kind: "hidden" });
  const [limit, setLimit] = useState<LimitLoad>({ kind: "loading" });
  const [tab, setTab] = useState("overview");

  const fetchCustomer = useCallback(async () => {
    setLoad({ kind: "loading" });
    const r = await getCustomer(customerId);
    setLoad(r.ok ? { kind: "loaded", data: r.data } : { kind: "error", error: r });
  }, [customerId]);

  const fetchLoans = useCallback(async () => {
    if (!showLoans) return;
    setLoans({ kind: "loading" });
    const r = await listLoans({ borrowerId: customerId, limit: 50 });
    setLoans(r.ok ? { kind: "loaded", data: r.data } : { kind: "error", error: r });
  }, [customerId, showLoans]);

  const fetchRequests = useCallback(async () => {
    if (!showRequests) return;
    setRequests({ kind: "loading" });
    const r = await listDataRequests(200);
    setRequests(r.ok ? { kind: "loaded", data: r.data.filter((d) => d.borrower_id === customerId) } : { kind: "error", error: r });
  }, [customerId, showRequests]);

  const fetchLimit = useCallback(
    async (quiet = false) => {
      if (!showLimit) return;
      if (!quiet) setLimit({ kind: "loading" });
      const r = await getBorrowerLimit(customerId);
      if (r.ok) setLimit({ kind: "loaded", limit: r.data });
      else if (r.status === 404) setLimit({ kind: "empty" });
      else if (r.code === "limit_policy_missing") setLimit({ kind: "not_set_up" });
      else setLimit({ kind: "error", error: r });
    },
    [customerId, showLimit],
  );

  useEffect(() => {
    void fetchCustomer();
  }, [fetchCustomer]);
  // Related reads start once the customer exists (a 404 customer needs nothing else).
  const found = load.kind === "loaded";
  useEffect(() => {
    if (!found) return;
    void fetchLoans();
    void fetchRequests();
    void fetchLimit();
  }, [found, fetchLoans, fetchRequests, fetchLimit]);

  if (load.kind === "loading" || load.kind === "hidden") return <LoadingState label="Loading customer…" rows={6} />;
  if (load.kind === "error") {
    return (
      <div className="space-y-4">
        <h1 className="page-title">Customer</h1>
        <ErrorState error={load.error} onRetry={() => void fetchCustomer()} title={load.error.status === 404 ? "No borrower with that id" : "Couldn't load this customer"} />
        <Link href="/customers" className="link inline-flex min-h-11 items-center">
          Back to customers
        </Link>
      </div>
    );
  }

  const c = load.data;
  const loanList = loans.kind === "loaded" ? loans.data : [];
  const current = loanList.find((l) => l.status === "active" || l.status === "awaiting_payout" || l.status === "payout_failed") ?? null;
  const requestList = requests.kind === "loaded" ? requests.data : [];
  const repayFrom = repaymentNumbers(loanList, c.mobile_money_number);
  const usedCard = loanList.some((l) => (l.payments ?? []).some((p) => methodOf(p) === "card"));
  const events = customerTimeline(c, loanList, requestList, limit);

  const tabs = [
    { id: "overview", label: "Overview" },
    ...(showLoans ? [{ id: "loans", label: `Loans${loans.kind === "loaded" ? ` (${loanList.length})` : ""}` }] : []),
    ...(showLimit ? [{ id: "limit", label: "Borrowing limit" }] : []),
    ...(showRequests ? [{ id: "requests", label: `Data requests${requests.kind === "loaded" ? ` (${requestList.length})` : ""}` }] : []),
    { id: "timeline", label: "Timeline" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/customers" className="link mb-2 inline-flex min-h-11 items-center gap-1 text-sm">
          <Icon name="arrow-left" size={16} />
          Customers
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-navy text-lg font-bold text-white ring-4 ring-brand-mint/50 motion-safe:animate-[lw-pop_.35s_ease-out_both]">
            {(c.full_name ?? "?").trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h1 className="page-title break-words">{c.full_name ?? "Name not given yet"}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <IdentityStatusChip status={c.identity.status} />
              {c.active ? (
                <StatusChip tone="success" label="Account active" icon={<Icon name="user-check" size={16} />} />
              ) : (
                <StatusChip tone="neutral" label="Account deactivated" icon={<Icon name="user-x" size={16} />} />
              )}
              <span className="text-text-muted">Joined {formatDay(c.created_at)}</span>
              <span className="font-mono text-xs text-text-muted" title={c.id}>
                {c.id}
              </span>
            </div>
          </div>
        </div>
      </div>

      <StatBlocks label="Customer figures">
        <StatBlock colour="navy" icon="shield-check" label="Identity" value={humanise(c.identity.status)} />
        <StatBlock
          colour="blue"
          icon="wallet"
          label="Current loan balance"
          value={loans.kind === "loaded" ? (current ? <span data-money>{money(current.balance)}</span> : "No open loan") : loans.kind === "hidden" ? "—" : "…"}
        />
        <StatBlock
          colour="green"
          icon="trending-up"
          label="Borrowing limit"
          value={!showLimit ? "—" : limit.kind === "loaded" ? <span data-money>{money(limit.limit.limit)}</span> : limit.kind === "loading" ? "…" : limit.kind === "empty" ? "None yet" : limit.kind === "not_set_up" ? "Not set up" : "Unavailable"}
        />
        <StatBlock colour={current && current.days_overdue > 0 ? "coral" : "navy"} icon="history" label="Loans" value={loans.kind === "loaded" ? `${loanList.length} total` : loans.kind === "hidden" ? "—" : "…"} />
      </StatBlocks>

      <Tabs label="Customer records" active={tab} onChange={setTab} tabs={tabs}>
        {tab === "overview" ? (
          <div className="grid gap-5 xl:grid-cols-2">
            <section aria-labelledby="c-contact" className="card">
              <h2 id="c-contact" className="card-title">
                Contact
              </h2>
              <Fields
                rows={[
                  ["Email", c.email ?? "—"],
                  ["Sign-in phone", <span key="p" className="font-mono">{c.sign_in_phone ?? "—"}</span>],
                  ["Last signed in", formatDateTime(c.last_sign_in_at)],
                  ["Marketing messages", c.marketing_opt_in ? "Opted in" : "Opted out"],
                ]}
              />
            </section>

            <section aria-labelledby="c-identity" className="card">
              <h2 id="c-identity" className="card-title flex items-center justify-between gap-2">
                Identity
                {can(me.roles, "identityReviews") ? (
                  <Link href={`/id-checks/${encodeURIComponent(c.id)}`} className="link text-sm font-medium">
                    Open ID check
                  </Link>
                ) : null}
              </h2>
              <Fields
                rows={[
                  ["Status", <IdentityStatusChip key="s" status={c.identity.status} />],
                  ["NIN", <span key="n" className="font-mono">{c.identity.nin_masked ?? "—"}</span>],
                  ["Card number", <span key="cn" className="font-mono">{c.identity.card_number_masked ?? "—"}</span>],
                  ["Submitted", formatDateTime(c.identity.submitted_at)],
                  ["Decided", formatDateTime(c.identity.decided_at)],
                  ["Reason", reasonLabel(c.identity.reason_code)],
                ]}
              />
            </section>

            <section aria-labelledby="c-methods" className="card" data-testid="payment-methods">
              <h2 id="c-methods" className="card-title">
                Payment methods
              </h2>
              <ul className="space-y-3">
                <li className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line p-3">
                  <span className="flex items-center gap-2">
                    <MethodTag method="mobile_money" />
                    <span className="font-mono">{c.mobile_money_number ?? "No number yet"}</span>
                  </span>
                  <span className="text-xs font-semibold text-brand-green-text">Primary · payouts and repayments</span>
                </li>
                {repayFrom.map((n) => (
                  <li key={n} className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line p-3">
                    <span className="flex items-center gap-2">
                      <MethodTag method="mobile_money" />
                      <span className="font-mono">{n}</span>
                    </span>
                    <span className="text-xs text-text-muted">Repaid from this number</span>
                  </li>
                ))}
                {usedCard ? (
                  <li className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line p-3">
                    <MethodTag method="card" />
                    <span className="text-xs text-text-muted">Has paid by card (hosted checkout; no card details are stored)</span>
                  </li>
                ) : null}
              </ul>
              <p className="hint">Other numbers the borrower saved in the app are not visible to staff yet; numbers they repaid from are listed.</p>
            </section>

            <section aria-labelledby="c-profile" className="card">
              <h2 id="c-profile" className="card-title">
                Profile (self-declared)
              </h2>
              {c.profile ? (
                <Fields
                  rows={[
                    ["District", c.profile.district],
                    ["Address", c.profile.address],
                    ["Employment", c.profile.employment_status ? humanise(c.profile.employment_status) : "—"],
                    ["Occupation", c.profile.occupation ?? "—"],
                    ["Employer", c.profile.employer ?? "—"],
                    ["Monthly income", <span key="i" data-money>{money(c.profile.monthly_income)}</span>],
                  ]}
                />
              ) : (
                <p className="text-sm text-text-muted">The borrower hasn&apos;t finished onboarding.</p>
              )}
              {c.referred.length > 0 || c.referral_code_used ? (
                <p className="mt-4 text-sm text-text-muted">
                  {c.referral_code_used ? `Joined with invite code ${c.referral_code_used}. ` : ""}
                  {c.referred.length > 0 ? `Invited ${c.referred.length} ${c.referred.length === 1 ? "friend" : "friends"}.` : ""}
                </p>
              ) : null}
            </section>
          </div>
        ) : null}

        {tab === "loans" ? (
          loans.kind === "loading" ? (
            <LoadingState label="Loading loans…" rows={3} />
          ) : loans.kind === "error" ? (
            <ErrorState error={loans.error} onRetry={() => void fetchLoans()} title="Couldn't load this customer's loans" />
          ) : loanList.length === 0 ? (
            <EmptyState icon="wallet" title="No loans yet">
              A loan appears here when the borrower accepts an offer.
            </EmptyState>
          ) : (
            <div className="space-y-3">
              <ul className="grid gap-3 lg:grid-cols-2">
                {loanList.map((l, i) => (
                  <li key={l.id} className="card motion-safe:animate-[lw-pop_.3s_ease-out_both]" style={{ animationDelay: `${i * 50}ms` }}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <Link href={`/loans/${encodeURIComponent(l.id)}`} className="font-mono font-bold text-text hover:underline" title={l.id}>
                          Loan {shortId(l.id)}
                        </Link>
                        <p className="text-xs text-text-muted">
                          {l.product_id} · accepted {formatDay(l.accepted_at)}
                        </p>
                      </div>
                      <LoanStatusChip status={l.status} daysOverdue={l.days_overdue} />
                    </div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                      <div>
                        <dt className="dl-label">Principal</dt>
                        <dd className="tabular-nums" data-money>{money(l.principal)}</dd>
                      </div>
                      <div>
                        <dt className="dl-label">Paid</dt>
                        <dd className="tabular-nums" data-money>{money(l.paid)}</dd>
                      </div>
                      <div>
                        <dt className="dl-label">Balance</dt>
                        <dd className="tabular-nums" data-money>{money(l.balance)}</dd>
                      </div>
                    </dl>
                    {can(me.roles, "applications") ? (
                      <Link href={`/applications/${encodeURIComponent(l.id)}`} className="link mt-2 inline-flex min-h-11 items-center text-sm">
                        Application {shortId(l.id)}
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="hint">Each loan keeps its application&apos;s number. Applications that were refused or expired aren&apos;t listed here yet.</p>
            </div>
          )
        ) : null}

        {tab === "limit" ? <BorrowerLimitPanel borrowerId={c.id} load={limit} onRetry={() => void fetchLimit()} onAdjusted={() => void fetchLimit(true)} /> : null}

        {tab === "requests" ? (
          requests.kind === "loading" ? (
            <LoadingState label="Loading data requests…" rows={2} />
          ) : requests.kind === "error" ? (
            <ErrorState error={requests.error} onRetry={() => void fetchRequests()} title="Couldn't load data requests" />
          ) : requestList.length === 0 ? (
            <EmptyState icon="file-pen" title="No data requests">
              Requests to see, correct or delete personal data appear here.
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {requestList.map((r) => (
                <li key={r.id} className="card" data-testid={`data-request-${r.id}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{DATA_REQUEST_KIND[r.kind] ?? r.kind}</h3>
                    <StatusChip
                      tone={r.status === "completed" ? "success" : r.status === "refused" ? "danger" : r.overdue ? "warning" : "info"}
                      label={r.status === "received" ? (r.overdue ? "Open · past due" : "Open") : humanise(r.status)}
                      icon={<Icon name={r.status === "received" ? "hourglass" : r.status === "completed" ? "circle-check" : "circle-x"} size={16} />}
                    />
                  </div>
                  {r.details ? <p className="mt-2 text-sm">{r.details}</p> : null}
                  <p className="mt-2 text-xs text-text-muted">
                    Received {formatDateTime(r.created_at)} · answer due {formatDay(r.due_at)}
                    {r.decided_at ? ` · decided ${formatDateTime(r.decided_at)}` : ""}
                  </p>
                  {r.note ? <p className="mt-1 text-sm text-text-muted">Note to borrower: {r.note}</p> : null}
                </li>
              ))}
            </ul>
          )
        ) : null}

        {tab === "timeline" ? <Timeline label="Customer timeline, newest first" events={events} /> : null}
      </Tabs>
    </div>
  );
}
