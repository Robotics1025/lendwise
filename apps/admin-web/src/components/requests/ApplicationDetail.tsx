"use client";

import type { ActivityItem as BackendActivity, ApplicationView, DecisionView, IdentityStatus, Offer, ReasonCode } from "@lendwise/api-types";
import { ArrowRight, Banknote, CalendarClock, CircleCheck, CircleX, Eye, History, Inbox, Lock, TrendingUp, UserPlus, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { ActivityTimeline, type ActivityItem } from "@/components/app/ActivityTimeline";
import { DetailCard, DetailLayout, DetailList } from "@/components/app/DetailLayout";
import { CreditScoreCard } from "@/components/requests/CreditScoreCard";
import { ErrorState } from "@/components/app/ErrorState";
import { StatCard } from "@/components/app/StatCard";
import { StatusBadge, statusStyle } from "@/components/app/StatusBadge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getActivity, getApplication, getBorrowerLimit, getIdentityReview, getReasonCodes, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatDay, formatIsoDate, formatTerm, humanise, money } from "@/lib/format";
import { compareAmount } from "@/lib/limits";
import { can } from "@/lib/roles";
import { canReadCustomers } from "@/lib/servicing";
import { isOpen } from "@/lib/sla";
import { cn } from "@/lib/utils";

import { useBorrowerNames } from "../BorrowerName";
import { BorrowerLimitPanel, LimitsNotSetUp, limitSummary, type LimitLoad } from "../borrower-limit/BorrowerLimitPanel";
import { useMe } from "../shell/MeContext";
import { productName } from "./ApplicationList";
import { AssignDialog } from "./AssignDialog";
import { DecisionForm } from "./DecisionForm";
import { idCheckHref } from "./IdentityList";
import { WaitBadge } from "./parts";
import { RecordTitle } from "@/lib/record-title";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; app: ApplicationView };
type Identity = { kind: "loading" } | { kind: "known"; status: IdentityStatus } | { kind: "unknown" };

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit", hour12: false });
const timeIn = (iso: string) => clock.format(new Date(iso));

export function isDecided(app: ApplicationView): boolean {
  return !isOpen(app.status) || app.decision !== null;
}

/** Income answers are optional since ADR 0014: the app asks only for the purpose. */
const NOT_ASKED = "Not asked";

/**
 * One loan application: the header (status, the borrower's ID status, how long it has left),
 * four summary figures, then Overview / Applicant / Activity / Borrowing limit tabs beside the
 * decision. Decided applications show the record and the offer instead of the form.
 */
export function ApplicationDetail({ applicationId }: { applicationId: string }) {
  const me = useMe();
  const canDecide = can(me.roles, "decideApplications");
  const canSeeLimit = can(me.roles, "borrowerLimits");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [codes, setCodes] = useState<ReasonCode[] | ApiFailure | null>(null);
  const [identity, setIdentity] = useState<Identity>({ kind: "loading" });
  const [limit, setLimit] = useState<LimitLoad>({ kind: "loading" });
  const [tab, setTab] = useState("overview");
  const [assigning, setAssigning] = useState(false);
  const [version, setVersion] = useState(0);
  const [now] = useState(() => new Date());
  const tabsRef = useRef<HTMLDivElement>(null);

  const fetchApp = useCallback(async () => {
    const result = await getApplication(applicationId);
    setLoad(result.ok ? { kind: "loaded", app: result.data } : { kind: "error", error: result });
    if (result.ok) setVersion((v) => v + 1);
    return result;
  }, [applicationId]);

  const fetchCodes = useCallback(async () => {
    const result = await getReasonCodes();
    setCodes(result.ok ? result.data : result);
  }, []);

  const borrowerId = load.kind === "loaded" ? load.app.borrower_id : null;
  const fetchIdentity = useCallback(async () => {
    if (!borrowerId) return;
    setIdentity({ kind: "loading" });
    const result = await getIdentityReview(borrowerId);
    if (result.ok) setIdentity({ kind: "known", status: result.data.status });
    else if (result.status === 404) setIdentity({ kind: "known", status: "not_started" });
    else setIdentity({ kind: "unknown" });
  }, [borrowerId]);

  /** `quiet`: refresh in place after an adjustment, without a loading flash. */
  const fetchLimit = useCallback(
    async (quiet = false) => {
      if (!borrowerId || !canSeeLimit) return;
      if (!quiet) setLimit({ kind: "loading" });
      const result = await getBorrowerLimit(borrowerId);
      if (result.ok) setLimit({ kind: "loaded", limit: result.data });
      else if (result.status === 404) setLimit({ kind: "empty" });
      else if (result.code === "limit_policy_missing") setLimit({ kind: "not_set_up" });
      else setLimit({ kind: "error", error: result });
    },
    [borrowerId, canSeeLimit],
  );

  useEffect(() => {
    void fetchApp();
    void fetchCodes();
  }, [fetchApp, fetchCodes]);
  useEffect(() => {
    void fetchIdentity();
  }, [fetchIdentity]);
  useEffect(() => {
    void fetchLimit();
  }, [fetchLimit]);

  const names = useBorrowerNames(borrowerId ? [borrowerId] : [], canReadCustomers(me.roles));

  function openLimitTab() {
    setTab("limit");
    requestAnimationFrame(() => {
      tabsRef.current?.scrollIntoView({ block: "start" });
      tabsRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    });
  }

  if (load.kind === "loading") return <DetailSkeleton />;
  if (load.kind === "error") {
    return (
      <DetailLayout back={{ href: "/requests", label: "Back to requests" }} title={`Application ${applicationId}`}>
        <ErrorState error={load.error} onRetry={() => void fetchApp()} title="Couldn't load this application" />
      </DetailLayout>
    );
  }

  const app = load.app;
  const decided = isDecided(app);
  const reasonCodes = Array.isArray(codes) ? codes : [];
  const borrowerName = names[app.borrower_id];
  const owner = app.assignee_id ? (app.assignee_id === me.id ? "You" : app.assignee_id) : "Unassigned";
  const aboveLimit = limit.kind === "loaded" && compareAmount(app.amount, limit.limit.limit) > 0;

  return (
    <DetailLayout
      back={{ href: "/requests", label: "Back to requests" }}
      title={
        <>
          <RecordTitle title={borrowerName ? `${borrowerName}'s application` : null} />
          Application <span className="break-all font-mono">{app.id}</span>
        </>
      }
      status={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge kind="application" status={app.status} />
          <IdentityBadge identity={identity} borrowerId={app.borrower_id} onRetry={() => void fetchIdentity()} />
          {isOpen(app.status) ? <WaitBadge dueAt={app.sla_due_at} now={now} /> : null}
        </span>
      }
      meta={
        <>
          {borrowerName ? (
            <>
              <Link href={`/customers/${encodeURIComponent(app.borrower_id)}`} className="font-medium text-foreground underline-offset-4 hover:underline">
                {borrowerName}
              </Link>
              {" · "}
            </>
          ) : null}
          {productName(app.product_id)} prices, version {app.product_version} · sent in {formatDateTime(app.submitted_at)}
        </>
      }
      actions={
        canDecide && isOpen(app.status) ? (
          <Button variant="outline" className="bg-card" onClick={() => setAssigning(true)}>
            <UserPlus aria-hidden="true" />
            {app.assignee_id === me.id ? "Reassign" : "Assign"}
          </Button>
        ) : null
      }
    >
      <section aria-label="Application figures" className={cn("grid gap-4 sm:grid-cols-2", canSeeLimit ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
        <StatCard label="Amount asked for" icon={Banknote} value={money(app.amount)} hint={formatTerm(app.term, app.term_unit)} />
        {canSeeLimit ? (
          <StatCard
            label="Borrowing limit"
            icon={TrendingUp}
            value={<span data-testid="review-limit">{limitSummary(limit) ?? <Skeleton className="h-8 w-32" />}</span>}
            hint={limit.kind === "loaded" && limit.limit.level !== null ? `Level ${limit.limit.level}` : undefined}
          />
        ) : null}
        <StatCard label="Answer by" icon={CalendarClock} value={formatDay(app.sla_due_at)} hint={decided ? "Decided" : `${timeIn(app.sla_due_at)} Kampala time`} />
        <StatCard label="Owner" icon={UserRound} value={owner} hint={app.assignee_id ? undefined : "Nobody has taken it yet"} />
      </section>

      {canSeeLimit && (aboveLimit || limit.kind === "not_set_up" || (limit.kind === "loaded" && limit.limit.status === "frozen")) ? (
        <div className="grid gap-3" data-testid="limit-strip">
          {aboveLimit && limit.kind === "loaded" ? (
            <Alert variant="warning" role="note" data-testid="above-limit">
              <TrendingUp aria-hidden="true" />
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>The amount asked for is above this borrower&apos;s current limit of {money(limit.limit.limit)}.</span>
                <Button variant="outline" size="sm" className="bg-card" onClick={openLimitTab}>
                  See limit and history
                  <ArrowRight aria-hidden="true" />
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          {limit.kind === "loaded" && limit.limit.status === "frozen" ? (
            <Alert variant="warning" role="note">
              <Lock aria-hidden="true" />
              <AlertDescription>This borrower&apos;s borrowing is frozen.</AlertDescription>
            </Alert>
          ) : null}
          {limit.kind === "not_set_up" ? <LimitsNotSetUp /> : null}
        </div>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div ref={tabsRef} className="min-w-0 scroll-mt-20">
          <Tabs value={tab} onValueChange={setTab} className="gap-4">
            <TabsList className="max-w-full justify-start overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
              <TabsTrigger value="overview" className="px-3">
                Overview
              </TabsTrigger>
              <TabsTrigger value="applicant" className="px-3">
                Applicant
              </TabsTrigger>
              <TabsTrigger value="activity" className="px-3">
                Activity
              </TabsTrigger>
              {canSeeLimit ? (
                <TabsTrigger value="limit" className="px-3">
                  Borrowing limit
                </TabsTrigger>
              ) : null}
            </TabsList>
            <TabsContent value="overview">
              <DetailCard title="The loan asked for">
                <DetailList
                  items={[
                    { label: "Amount", value: <span className="tabular-nums">{money(app.amount)}</span> },
                    { label: "Term", value: formatTerm(app.term, app.term_unit) },
                    { label: "Priced at", value: `${productName(app.product_id)}, version ${app.product_version}` },
                    {
                      label: "Borrower",
                      value: canReadCustomers(me.roles) ? (
                        <Link href={`/customers/${encodeURIComponent(app.borrower_id)}`} className="underline-offset-4 hover:underline">
                          {borrowerName ?? <span className="font-mono">{app.borrower_id}</span>}
                        </Link>
                      ) : (
                        <span className="font-mono">{app.borrower_id}</span>
                      ),
                    },
                    { label: "Sent in", value: formatDateTime(app.submitted_at) },
                    { label: "Answer by", value: formatDateTime(app.sla_due_at) },
                    { label: "Owner", value: app.assignee_id && app.assignee_id !== me.id ? <span className="font-mono">{app.assignee_id}</span> : owner },
                  ]}
                />
              </DetailCard>
            </TabsContent>
            <TabsContent value="applicant">
              <ApplicantCard app={app} />
            </TabsContent>
            <TabsContent value="activity">
              <ActivityCard applicationId={app.id} version={version} now={now} />
            </TabsContent>
            {canSeeLimit ? (
              <TabsContent value="limit">
                <BorrowerLimitPanel borrowerId={app.borrower_id} load={limit} onRetry={() => void fetchLimit()} onAdjusted={() => void fetchLimit(true)} />
              </TabsContent>
            ) : null}
          </Tabs>
        </div>

        <aside aria-label="Decision" className="grid gap-4 lg:sticky lg:top-20">
          <CreditScoreCard applicationId={app.id} canRecheck={canDecide && !decided} />
          {decided && app.decision ? <DecisionRecord decision={app.decision} offer={app.offer} codes={reasonCodes} /> : null}
          {decided && !app.decision ? (
            <DetailCard title="Decided">
              <p className="text-sm">This application is {statusStyle("application", app.status).label.toLowerCase()}, but no decision record was returned.</p>
            </DetailCard>
          ) : null}
          {!decided && canDecide && codes && !Array.isArray(codes) ? <ErrorState error={codes} onRetry={() => void fetchCodes()} title="Couldn't load the reasons" /> : null}
          {!decided && canDecide && codes === null ? (
            <Card>
              <CardContent className="grid gap-3" role="status">
                <span className="sr-only">Loading reasons…</span>
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-24 w-full" />
              </CardContent>
            </Card>
          ) : null}
          {!decided && canDecide && Array.isArray(codes) ? (
            <DecisionForm
              key={app.id}
              app={app}
              codes={codes}
              identity={identity.kind === "known" ? identity.status : null}
              onDecided={(next) => {
                setLoad({ kind: "loaded", app: next });
                setVersion((v) => v + 1);
              }}
              refetch={fetchApp}
              onIdentityStale={() => void fetchIdentity()}
            />
          ) : null}
          {!decided && !canDecide ? (
            <Alert variant="info" role="note">
              <Eye aria-hidden="true" />
              <AlertDescription>Read-only: your role can view applications but not decide them.</AlertDescription>
            </Alert>
          ) : null}
        </aside>
      </div>

      <AssignDialog
        open={assigning}
        applicationIds={[app.id]}
        onClose={() => setAssigning(false)}
        onAssigned={(updated) => {
          setLoad({ kind: "loaded", app: updated[0]! });
          setVersion((v) => v + 1);
        }}
      />
    </DetailLayout>
  );
}

function IdentityBadge({ identity, borrowerId, onRetry }: { identity: Identity; borrowerId: string; onRetry: () => void }) {
  if (identity.kind === "loading") return <Skeleton className="h-6 w-24 rounded-full" />;
  if (identity.kind === "unknown") {
    return (
      <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
        ID status unavailable
        <Button variant="link" size="sm" className="h-auto p-0" onClick={onRetry}>
          Retry
        </Button>
      </span>
    );
  }
  const { tone, label } = statusStyle("identity", identity.status);
  return (
    <Link href={idCheckHref(borrowerId)} className="rounded-full focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring">
      <span className="sr-only">Borrower identity: </span>
      <StatusBadge tone={tone} label={`ID ${label.toLowerCase()}`} />
      <span className="sr-only"> (open ID check)</span>
    </Link>
  );
}

function ApplicantCard({ app }: { app: ApplicationView }) {
  const a = app.applicant;
  if (!a) {
    return (
      <DetailCard title="What the borrower told us">
        <p className="text-sm text-muted-foreground">This application was sent without applicant details.</p>
      </DetailCard>
    );
  }
  return (
    <DetailCard title="What the borrower told us" action={<StatusBadge tone="info" label="Self-declared — not verified" />}>
      <DetailList
        items={[
          { label: "NIN", value: <span className="font-mono">{a.nin}</span> },
          { label: "Date of birth", value: formatIsoDate(a.date_of_birth) },
          { label: "Mobile money number", value: <span className="font-mono">{a.mobile_money_number}</span> },
          { label: "Income from", value: a.income_source == null ? NOT_ASKED : humanise(a.income_source) },
          { label: "Monthly income", value: <span className="tabular-nums">{a.monthly_income == null ? NOT_ASKED : money(a.monthly_income)}</span> },
          { label: "Other loan repayments", value: <span className="tabular-nums">{a.existing_loans == null ? NOT_ASKED : money(a.existing_loans)}</span> },
          { label: "Can repay each week", value: <span className="tabular-nums">{a.weekly_affordable_repayment == null ? NOT_ASKED : money(a.weekly_affordable_repayment)}</span> },
          { label: "What the loan is for", value: a.purpose },
        ]}
      />
    </DetailCard>
  );
}

const EVENT_ICONS: { match: RegExp; icon: LucideIcon; tone: "info" | "success" | "danger" | "warning" | "neutral" }[] = [
  { match: /submit/i, icon: Inbox, tone: "info" },
  { match: /assign/i, icon: UserPlus, tone: "neutral" },
  { match: /approv|accept/i, icon: CircleCheck, tone: "success" },
  { match: /reject|declin/i, icon: CircleX, tone: "danger" },
  { match: /expire/i, icon: CalendarClock, tone: "warning" },
];

export function toActivityItems(items: BackendActivity[]): ActivityItem[] {
  return items.map((item, i) => {
    const kind = EVENT_ICONS.find((e) => e.match.test(item.event_type));
    const what = humanise(item.event_type.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase());
    return {
      id: `${item.occurred_at}-${i}`,
      at: item.occurred_at,
      title: item.summary,
      detail: item.actor_id ? `${what} · ${item.actor_id}` : what,
      icon: kind?.icon ?? History,
      tone: kind?.tone ?? "neutral",
    };
  });
}

/** What happened to the application (GET …/activity), newest first, grouped by day. */
function ActivityCard({ applicationId, version, now }: { applicationId: string; version: number; now: Date }) {
  const [load, setLoad] = useState<{ kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: BackendActivity[] }>({ kind: "loading" });
  const fetchItems = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await getActivity(applicationId);
    setLoad(result.ok ? { kind: "loaded", items: result.data } : { kind: "error", error: result });
  }, [applicationId]);
  useEffect(() => {
    void fetchItems();
  }, [fetchItems, version]);

  return (
    <DetailCard title="Activity">
      {load.kind === "loading" ? (
        <div role="status" className="grid gap-3">
          <span className="sr-only">Loading activity…</span>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : load.kind === "error" ? (
        <ErrorState error={load.error} onRetry={() => void fetchItems()} title="Couldn't load the activity" />
      ) : (
        <ActivityTimeline items={toActivityItems(load.items)} now={now} empty="No activity yet." />
      )}
    </DetailCard>
  );
}

/** The read-only record of a decision and the offer it made. Deliberately has no actions. */
function DecisionRecord({ decision, offer, codes }: { decision: DecisionView; offer: Offer | null; codes: ReasonCode[] }) {
  const approve = decision.outcome === "approve";
  const label = (code: string) => codes.find((c) => c.code === code)?.label.replace(/_/g, " ");
  return (
    <Card className={cn("border-l-4", approve ? "border-l-status-success" : "border-l-status-danger")}>
      <CardContent className="grid gap-4">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          {approve ? <CircleCheck aria-hidden="true" className="size-5 text-status-success" /> : <CircleX aria-hidden="true" className="size-5 text-status-danger" />}
          Decision recorded: {approve ? "Approved" : "Turned down"}
        </h2>
        <p className="text-sm text-muted-foreground">Decisions are final and can&apos;t be changed from the console.</p>
        <DetailList
          className="sm:grid-cols-1"
          items={[
            { label: "Decided by", value: <span className="font-mono">{decision.actor_id ?? "—"}</span> },
            { label: "Decided at", value: formatDateTime(decision.decided_at) },
            {
              label: "Reasons",
              value: (
                <ul className="grid gap-0.5">
                  {decision.reason_codes.map((c) => (
                    <li key={c}>
                      <span className="font-mono">{c}</span>
                      {label(c) ? ` ${label(c)}` : ""}
                    </li>
                  ))}
                </ul>
              ),
            },
            { label: "Internal note", value: decision.note ? <span className="whitespace-pre-wrap">{decision.note}</span> : <span className="text-muted-foreground">No note</span> },
          ]}
        />
        {offer ? (
          <div className="grid gap-3 rounded-xl bg-muted p-4">
            <h3 className="text-sm font-semibold">Offer made</h3>
            <DetailList
              items={[
                { label: "To pay back", value: <span className="text-lg font-bold tabular-nums">{money(offer.quote.total_repayable)}</span> },
                { label: "Borrower receives", value: <span className="tabular-nums">{money(offer.quote.amount_received)}</span> },
                { label: "Offer ends", value: formatDateTime(offer.expires_at) },
                { label: "Accepted", value: offer.accepted_at ? formatDateTime(offer.accepted_at) : "Not yet" },
              ]}
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function DetailSkeleton() {
  return (
    <div role="status" className="grid gap-6">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-9 w-72" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}
