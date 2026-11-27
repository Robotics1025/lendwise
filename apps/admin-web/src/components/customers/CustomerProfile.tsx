"use client";

import type { Customer, StaffDataRequest } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { Banknote, CircleCheck, CircleX, CreditCard, FilePen, FileText, IdCard, Inbox, KeyRound, Send, ShieldCheck, Smartphone, TrendingUp, UserPlus, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { ActivityTimeline, type ActivityItem } from "@/components/app/ActivityTimeline";
import { DataTable } from "@/components/app/DataTable";
import { DetailCard, DetailLayout, DetailList } from "@/components/app/DetailLayout";
import { EmptyState } from "@/components/app/EmptyState";
import { ErrorState } from "@/components/app/ErrorState";
import { StatCard } from "@/components/app/StatCard";
import { StatusBadge, type StatusTone } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getBorrowerLimit, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatDay, humanise, money } from "@/lib/format";
import { productName } from "@/lib/loans";
import { reasonLabel } from "@/lib/identity";
import { CAUSE_LABELS } from "@/lib/limits";
import { can } from "@/lib/roles";
import { canReadDataRequests, canReadLoans, methodOf, shortId, type LoanView } from "@/lib/servicing";
import { getCustomer, listDataRequests, listLoans } from "@/lib/servicing-api";

import { BorrowerLimitPanel, limitSummary, type LimitLoad } from "../borrower-limit/BorrowerLimitPanel";
import { DetailSkeleton } from "../requests/ApplicationDetail";
import { idCheckHref } from "../requests/IdentityList";
import { AVATAR_LABEL, PersonAvatar } from "../requests/parts";
import { useMe } from "../shell/MeContext";
import { RecordTitle } from "@/lib/record-title";

type Load<T> = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; data: T } | { kind: "hidden" };

const DATA_REQUEST_KIND: Record<string, string> = {
  access: "Copy of my data",
  deletion: "Delete my data",
  correction: "Correct my data",
  withdraw_consent: "Withdraw consent",
};

const OPEN_LOAN = new Set(["active", "awaiting_payout", "payout_failed"]);

/** Mobile money numbers a borrower repaid from, other than the primary, from their loans' payments. */
export function repaymentNumbers(loans: LoanView[], primary: string | null): string[] {
  const seen = new Set<string>();
  for (const l of loans) for (const p of l.payments ?? []) if (p.kind === "repayment" && p.pay_from && p.pay_from !== primary) seen.add(p.pay_from);
  return [...seen];
}

const ev = (id: string, at: string | null | undefined, icon: LucideIcon, tone: StatusTone, title: string, detail?: string): ActivityItem[] => (at ? [{ id, at, icon, tone, title, detail }] : []);

/** Everything that happened to this borrower that the console can see, for the Timeline tab. */
export function customerTimeline(c: Customer, loans: LoanView[], requests: StaffDataRequest[], limit: LimitLoad): ActivityItem[] {
  const items: ActivityItem[] = [
    ...ev("created", c.created_at, UserPlus, "info", "Account created"),
    ...ev("onboarded", c.onboarding_completed_at, CircleCheck, "success", "Finished signing up"),
    ...ev("signin", c.last_sign_in_at, KeyRound, "neutral", "Last signed in"),
  ];
  for (const h of c.identity_history ?? []) {
    const tone: StatusTone = /reject/.test(h.action) ? "danger" : /verif/.test(h.action) ? "success" : "info";
    items.push(
      ...ev(
        `id-${h.id}`,
        h.occurred_at,
        IdCard,
        tone,
        humanise(h.action.replace(/^identity\./, "identity ").replace(/\./g, " ")),
        h.detail?.reason_code ? reasonLabel(h.detail.reason_code) : undefined,
      ),
    );
  }
  for (const k of c.consents ?? []) {
    items.push(...ev(`consent-${k.kind}`, k.recorded_at, FileText, k.granted ? "success" : "warning", `${k.granted ? "Gave" : "Refused"} consent: ${humanise(k.kind)}`, `Notice ${k.notice_version}`));
  }
  for (const l of loans) {
    const ref = shortId(l.id);
    items.push(...ev(`loan-${l.id}`, l.accepted_at, Wallet, "info", `Accepted loan ${ref}`, money(l.principal)));
    items.push(...ev(`loan-on-${l.id}`, l.activated_at, Send, "success", `Loan ${ref} paid out`, money(l.amount_received)));
    items.push(...ev(`loan-off-${l.id}`, l.closed_at, CircleCheck, "success", `Loan ${ref} closed`));
    for (const p of l.payments ?? []) {
      if (p.kind !== "repayment") continue;
      const tone: StatusTone = p.status === "succeeded" ? "success" : p.status === "failed" ? "danger" : "warning";
      items.push(
        ...ev(`pay-${p.id}`, p.created_at, methodOf(p) === "card" ? CreditCard : Banknote, tone, `Repayment ${p.status}`, `${money(p.amount)} by ${methodOf(p) === "card" ? "card" : "mobile money"}`),
      );
    }
  }
  for (const r of requests) {
    items.push(...ev(`dr-${r.id}`, r.created_at, FilePen, "info", `Data request: ${DATA_REQUEST_KIND[r.kind] ?? r.kind}`));
    items.push(
      ...ev(`dr-done-${r.id}`, r.decided_at, r.status === "completed" ? CircleCheck : CircleX, r.status === "completed" ? "success" : "danger", `Data request ${r.status}`, r.note ?? undefined),
    );
  }
  if (limit.kind === "loaded") {
    (limit.limit.history ?? []).forEach((h, i) =>
      items.push(
        ...ev(
          `limit-${i}-${h.at}`,
          h.at,
          TrendingUp,
          h.cause === "demotion" || h.cause === "hold" ? "warning" : "success",
          `Limit ${money(h.from_limit)} → ${money(h.to_limit)}`,
          CAUSE_LABELS[h.cause] ?? h.cause,
        ),
      ),
    );
  }
  return items;
}

function LoanStatus({ loan }: { loan: LoanView }) {
  if (loan.status === "active" && loan.days_overdue > 0) return <StatusBadge tone="danger" label={`Late · ${loan.days_overdue} ${loan.days_overdue === 1 ? "day" : "days"}`} />;
  return <StatusBadge kind="loan" status={loan.status} />;
}

const LOAN_COLUMNS: ColumnDef<LoanView, unknown>[] = [
  {
    id: "loan",
    header: "Loan",
    accessorFn: (l) => l.id,
    cell: ({ row: { original: l } }) => (
      <span className="grid">
        <Link href={`/loans/${encodeURIComponent(l.id)}`} className="font-medium text-foreground hover:underline" title={l.id}>
          Loan {shortId(l.id)}
        </Link>
        <span className="text-xs text-muted-foreground">
          {productName(l.product_id)}, accepted {formatDay(l.accepted_at)}
        </span>
      </span>
    ),
  },
  { id: "status", header: "Status", accessorFn: (l) => l.status, cell: ({ row: { original: l } }) => <LoanStatus loan={l} /> },
  {
    id: "principal",
    header: "Lent",
    accessorFn: (l) => Number(l.principal),
    meta: { className: "hidden md:table-cell text-right" },
    cell: ({ row: { original: l } }) => <span className="tabular-nums">{money(l.principal)}</span>,
  },
  {
    id: "paid",
    header: "Paid back",
    accessorFn: (l) => Number(l.paid),
    meta: { className: "hidden md:table-cell text-right" },
    cell: ({ row: { original: l } }) => <span className="tabular-nums">{money(l.paid)}</span>,
  },
  {
    id: "balance",
    header: "Still owed",
    accessorFn: (l) => Number(l.balance),
    meta: { className: "text-right" },
    cell: ({ row: { original: l } }) => <span className="font-semibold tabular-nums text-foreground">{money(l.balance)}</span>,
  },
];

function dataRequestBadge(r: StaffDataRequest): { tone: StatusTone; label: string } {
  if (r.status === "received") return r.overdue ? { tone: "danger", label: "Open · past due" } : { tone: "info", label: "Open" };
  return r.status === "completed" ? { tone: "success", label: "Completed" } : { tone: "danger", label: "Refused" };
}

/** Customer 360 for staff: who they are, their loans and applications, how they pay, their limit, data requests and a timeline. */
export function CustomerProfile({ customerId, embedded = false }: { customerId: string; embedded?: boolean }) {
  const me = useMe();
  const showLimit = can(me.roles, "borrowerLimits");
  const showRequests = canReadDataRequests(me.roles);
  const showLoans = canReadLoans(me.roles);
  const showApplications = can(me.roles, "applications");
  const [load, setLoad] = useState<Load<Customer>>({ kind: "loading" });
  const [loans, setLoans] = useState<Load<LoanView[]>>(showLoans ? { kind: "loading" } : { kind: "hidden" });
  const [requests, setRequests] = useState<Load<StaffDataRequest[]>>(showRequests ? { kind: "loading" } : { kind: "hidden" });
  const [limit, setLimit] = useState<LimitLoad>({ kind: "loading" });
  const [now] = useState(() => new Date());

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
    // The endpoint can't filter by borrower: read up to 200 and keep this borrower's.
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

  if (load.kind === "loading" || load.kind === "hidden") return <DetailSkeleton />;
  if (load.kind === "error") {
    return (
      <DetailLayout back={embedded ? undefined : { href: "/customers", label: "Back to customers" }} title="Customer">
        <ErrorState error={load.error} onRetry={() => void fetchCustomer()} title={load.error.status === 404 ? "No borrower with that id" : "Couldn't load this customer"} />
      </DetailLayout>
    );
  }

  const c = load.data;
  const loanList = loans.kind === "loaded" ? loans.data : [];
  const current = loanList.find((l) => OPEN_LOAN.has(l.status)) ?? null;
  const requestList = requests.kind === "loaded" ? requests.data : [];
  const repayFrom = repaymentNumbers(loanList, c.mobile_money_number);
  const usedCard = loanList.some((l) => (l.payments ?? []).some((p) => methodOf(p) === "card"));
  const loading = (l: Load<unknown>) => l.kind === "loading";

  const tabs = [
    { value: "overview", label: "Overview", content: <Overview c={c} /> },
    ...(showLoans ? [{ value: "loans", label: "Loans", count: loans.kind === "loaded" ? loanList.length : undefined, content: <LoansTab loans={loans} onRetry={() => void fetchLoans()} /> }] : []),
    ...(showApplications && showLoans ? [{ value: "applications", label: "Applications", content: <ApplicationsTab loans={loans} onRetry={() => void fetchLoans()} /> }] : []),
    {
      value: "payment-methods",
      label: "Payment methods",
      content: <PaymentMethods primary={c.mobile_money_number} repayFrom={repayFrom} usedCard={usedCard} />,
    },
    ...(showLimit
      ? [{ value: "limit", label: "Borrowing limit", content: <BorrowerLimitPanel borrowerId={c.id} load={limit} onRetry={() => void fetchLimit()} onAdjusted={() => void fetchLimit(true)} /> }]
      : []),
    ...(showRequests
      ? [
          {
            value: "data-requests",
            label: "Data requests",
            count: requests.kind === "loaded" ? requestList.length : undefined,
            content: <DataRequestsTab requests={requests} onRetry={() => void fetchRequests()} />,
          },
        ]
      : []),
    {
      value: "timeline",
      label: "Timeline",
      content: (
        <DetailCard title="Timeline" description="Newest first, in Kampala time.">
          <div aria-label="Customer timeline, newest first" role="group">
            <ActivityTimeline items={customerTimeline(c, loanList, requestList, limit)} now={now} empty="Nothing recorded yet." />
          </div>
        </DetailCard>
      ),
    },
  ];

  return (
    <DetailLayout
      back={embedded ? undefined : { href: "/customers", label: "Back to customers" }}
      title={
        <span className="flex items-center gap-3">
          <RecordTitle title={c.full_name} />
          <PersonAvatar name={c.full_name} size="xl" accountId={c.id} avatarVersion={c.avatar_version} />
          <span className="min-w-0 break-words">{c.full_name ?? "Name not given yet"}</span>
        </span>
      }
      status={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge kind="identity" status={c.identity.status} />
          {c.active ? <StatusBadge tone="success" label="Account active" /> : <StatusBadge tone="neutral" label="Account closed" />}
        </span>
      }
      meta={
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          {c.email ? <span className="break-all">{c.email}</span> : null}
          {c.sign_in_phone ? <span className="font-mono">{c.sign_in_phone}</span> : null}
          <span>Joined {formatDay(c.created_at)}</span>
          {c.avatar_version !== null ? <span>{AVATAR_LABEL}</span> : null}
        </span>
      }
      actions={
        can(me.roles, "identityReviews") ? (
          <Button asChild variant="outline" className="bg-card">
            <Link href={idCheckHref(c.id)}>
              <ShieldCheck aria-hidden="true" />
              Open ID check
            </Link>
          </Button>
        ) : null
      }
    >
      <section aria-label="Customer figures" className={embedded ? "grid gap-4 sm:grid-cols-2" : "grid gap-4 sm:grid-cols-2 xl:grid-cols-4"}>
        <StatCard
          label="Owes now"
          icon={Wallet}
          value={!showLoans ? "—" : loading(loans) ? null : current ? money(current.balance) : "No open loan"}
          hint={current && current.days_overdue > 0 ? `${current.days_overdue} days late` : current ? `Loan ${shortId(current.id)}` : undefined}
          badge={current && current.days_overdue > 0 ? { text: "Late", tone: "danger" } : undefined}
        />
        <StatCard label="Borrowing limit" icon={TrendingUp} value={showLimit ? limitSummary(limit) : "—"} />
        <StatCard label="Loans" icon={Banknote} value={!showLoans ? "—" : loading(loans) ? null : loans.kind === "loaded" ? `${loanList.length} in total` : "Unavailable"} />
        <StatCard
          label="Identity"
          icon={IdCard}
          value={<StatusBadge kind="identity" status={c.identity.status} className="h-7 text-sm" />}
          hint={c.identity.decided_at ? `Decided ${formatDay(c.identity.decided_at)}` : undefined}
        />
      </section>
      <Tabs defaultValue="overview" className="min-w-0 gap-6">
        <TabsList className="max-w-full justify-start overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
          {tabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value} className="px-3">
              {t.label}
              {"count" in t && t.count !== undefined ? <span className="ml-1 rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{t.count}</span> : null}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((t) => (
          <TabsContent key={t.value} value={t.value} className="grid gap-6">
            {t.content}
          </TabsContent>
        ))}
      </Tabs>
    </DetailLayout>
  );
}

function Overview({ c }: { c: Customer }) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <DetailCard title="Contact">
        <DetailList
          items={[
            { label: "Email", value: <span className="break-all">{c.email ?? "—"}</span> },
            { label: "Sign-in phone", value: <span className="font-mono">{c.sign_in_phone ?? "—"}</span> },
            { label: "Last signed in", value: formatDateTime(c.last_sign_in_at) },
            { label: "Marketing messages", value: c.marketing_opt_in ? "Opted in" : "Opted out" },
          ]}
        />
      </DetailCard>
      <DetailCard title="Identity">
        <DetailList
          items={[
            { label: "Status", value: <StatusBadge kind="identity" status={c.identity.status} /> },
            { label: "NIN", value: <span className="font-mono">{c.identity.nin_masked ?? "—"}</span> },
            { label: "Card number", value: <span className="font-mono">{c.identity.card_number_masked ?? "—"}</span> },
            { label: "Sent in", value: formatDateTime(c.identity.submitted_at) },
            { label: "Decided", value: formatDateTime(c.identity.decided_at) },
            { label: "Reason", value: reasonLabel(c.identity.reason_code) },
          ]}
        />
      </DetailCard>
      <DetailCard title="About them" description="Self-declared when they signed up.">
        {c.profile ? (
          <DetailList
            items={[
              { label: "District", value: c.profile.district },
              { label: "Address", value: c.profile.address },
              { label: "Work", value: c.profile.employment_status ? humanise(c.profile.employment_status) : "—" },
              { label: "Occupation", value: c.profile.occupation ?? "—" },
              { label: "Employer", value: c.profile.employer ?? "—" },
              { label: "Monthly income", value: <span className="tabular-nums">{money(c.profile.monthly_income)}</span> },
            ]}
          />
        ) : (
          <p className="text-sm text-muted-foreground">They haven&apos;t finished signing up.</p>
        )}
      </DetailCard>
      <DetailCard title="Invites">
        <DetailList
          items={[
            { label: "Joined with invite code", value: c.referral_code_used ? <span className="font-mono">{c.referral_code_used}</span> : "No" },
            { label: "Friends invited", value: String(c.referred.length) },
          ]}
        />
      </DetailCard>
    </div>
  );
}

function LoansTab({ loans, onRetry }: { loans: Load<LoanView[]>; onRetry: () => void }) {
  if (loans.kind === "error") return <ErrorState error={loans.error} onRetry={onRetry} title="Couldn't load this customer's loans" />;
  return (
    <DataTable
      caption="Loans"
      columns={LOAN_COLUMNS}
      data={loans.kind === "loaded" ? loans.data : []}
      getRowId={(l) => l.id}
      loading={loans.kind === "loading"}
      rowHref={(l) => `/loans/${encodeURIComponent(l.id)}`}
      empty={{ icon: Wallet, title: "No loans yet", description: "A loan appears here when the borrower accepts an offer." }}
    />
  );
}

function ApplicationsTab({ loans, onRetry }: { loans: Load<LoanView[]>; onRetry: () => void }) {
  if (loans.kind === "error") return <ErrorState error={loans.error} onRetry={onRetry} title="Couldn't load this customer's applications" />;
  const list = loans.kind === "loaded" ? loans.data : [];
  return (
    <DetailCard title="Applications" description="Each loan keeps its application's number. Applications that were turned down or expired aren't listed here yet.">
      {loans.kind === "loading" ? (
        <Skeleton className="h-16 w-full" />
      ) : list.length === 0 ? (
        <EmptyState icon={Inbox} title="No accepted applications" description="An application appears here once the borrower accepts its offer." className="border-0" />
      ) : (
        <ul className="grid gap-3">
          {list.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
              <span className="grid">
                <Link href={`/requests/applications/${encodeURIComponent(l.id)}`} className="font-medium text-foreground hover:underline" title={l.id}>
                  Application {shortId(l.id)}
                </Link>
                <span className="text-xs text-muted-foreground">Accepted {formatDay(l.accepted_at)}</span>
              </span>
              <span className="flex items-center gap-3">
                <span className="font-semibold tabular-nums">{money(l.principal)}</span>
                <StatusBadge kind="application" status="offer_accepted" />
              </span>
            </li>
          ))}
        </ul>
      )}
    </DetailCard>
  );
}

function MethodRow({ icon: Icon, title, detail, badge }: { icon: LucideIcon; title: ReactNode; detail: string; badge?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
      <span className="flex items-center gap-3">
        <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <Icon className="size-4" />
        </span>
        <span className="grid">
          <span className="font-medium text-foreground">{title}</span>
          <span className="text-xs text-muted-foreground">{detail}</span>
        </span>
      </span>
      {badge}
    </li>
  );
}

function PaymentMethods({ primary, repayFrom, usedCard }: { primary: string | null; repayFrom: string[]; usedCard: boolean }) {
  return (
    <DetailCard title="Payment methods" description="Numbers they saved in the app aren't visible to staff yet; numbers they repaid from are listed.">
      <ul className="grid gap-3" data-testid="payment-methods">
        <MethodRow
          icon={Smartphone}
          title={<span className="font-mono">{primary ?? "No number yet"}</span>}
          detail="Mobile money · payouts and repayments"
          badge={<StatusBadge tone="success" label="Primary" />}
        />
        {repayFrom.map((n) => (
          <MethodRow key={n} icon={Smartphone} title={<span className="font-mono">{n}</span>} detail="Mobile money · repaid from this number" />
        ))}
        {usedCard ? <MethodRow icon={CreditCard} title="Card" detail="Has paid by card (hosted checkout; no card details are stored)" /> : null}
      </ul>
    </DetailCard>
  );
}

function DataRequestsTab({ requests, onRetry }: { requests: Load<StaffDataRequest[]>; onRetry: () => void }) {
  if (requests.kind === "error") return <ErrorState error={requests.error} onRetry={onRetry} title="Couldn't load data requests" />;
  if (requests.kind !== "loaded") return <Skeleton className="h-24 w-full rounded-2xl" />;
  if (requests.data.length === 0) return <EmptyState icon={FilePen} title="No data requests" description="Requests to see, correct or delete personal data appear here." />;
  return (
    <ul className="grid gap-4">
      {requests.data.map((r) => {
        const badge = dataRequestBadge(r);
        return (
          <li key={r.id} data-testid={`data-request-${r.id}`}>
            <DetailCard title={DATA_REQUEST_KIND[r.kind] ?? r.kind} action={<StatusBadge tone={badge.tone} label={badge.label} />}>
              <div className="grid gap-3">
                {r.details ? <p className="text-sm">{r.details}</p> : null}
                <DetailList
                  items={[
                    { label: "Received", value: formatDateTime(r.created_at) },
                    { label: "Answer due", value: formatDay(r.due_at) },
                    ...(r.decided_at ? [{ label: "Decided", value: formatDateTime(r.decided_at) }] : []),
                    ...(r.note ? [{ label: "Note to the borrower", value: r.note }] : []),
                  ]}
                />
              </div>
            </DetailCard>
          </li>
        );
      })}
    </ul>
  );
}
