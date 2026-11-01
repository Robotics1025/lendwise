"use client";

import { formatDate, formatUGX } from "@lendwise/ui";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { ApplicationView, BorrowingLimit, IdentityStatus } from "@/lib/api-types";
import { getBorrowingLimit, listMyApplications } from "@/lib/client-api";
import { formatTerm } from "@/lib/format";
import { newestFirst, statusLabel } from "@/lib/status";

import { Icon, type IconName } from "../Icon";
import { IdentityBanner } from "../identity/IdentityBanner";

type Load<T> = { kind: "loading" } | { kind: "error"; message: string } | { kind: "loaded"; data: T };

/**
 * The borrower dashboard from the Figma "portal ui" page. Only data the backend holds is shown:
 * the borrowing limit and loan applications (and an accepted offer's schedule). Loan balances,
 * repayments and a credit rating do not exist yet, so those cards say so instead of inventing numbers.
 */
export function DashboardView({
  firstName = "",
  identityStatus = null,
}: {
  firstName?: string;
  identityStatus?: IdentityStatus | null;
}) {
  const [apps, setApps] = useState<Load<ApplicationView[]>>({ kind: "loading" });
  const [limit, setLimit] = useState<Load<BorrowingLimit | null>>({ kind: "loading" });

  const load = useCallback(async () => {
    setApps({ kind: "loading" });
    setLimit({ kind: "loading" });
    const [a, l] = await Promise.all([listMyApplications(), getBorrowingLimit()]);
    setApps(a.ok ? { kind: "loaded", data: newestFirst(a.data.items) } : { kind: "error", message: a.message });
    setLimit(
      l.ok
        ? { kind: "loaded", data: l.data }
        : l.status === 404
          ? { kind: "loaded", data: null }
          : { kind: "error", message: l.message },
    );
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const items = apps.kind === "loaded" ? apps.data : [];
  const latest = items[0] ?? null;
  const loan = items.find((a) => a.status === "offer_accepted" && a.offer) ?? null;
  const live = latest && ["submitted", "in_review", "approved"].includes(latest.status) ? latest : null;

  return (
    <div className="flex flex-col gap-[14px]">
      <h1 className="text-[24px] font-bold text-[var(--d-heading)] lg:hidden">
        {firstName ? `Welcome back, ${firstName}` : "Welcome back"} <span aria-hidden="true">👋</span>
      </h1>
      <IdentityBanner status={identityStatus} />

      {apps.kind === "error" ? (
        <div role="alert" className="d-card flex flex-wrap items-center gap-3 p-4 text-[14px] text-[var(--d-label)]">
          {apps.message}
          <button type="button" className="d-soft-button" onClick={() => void load()}>
            <Icon name="refresh-cw" size={16} />
            Try again
          </button>
        </div>
      ) : null}

      <section aria-label="Account overview" className="grid gap-[12px] sm:grid-cols-2 xl:grid-cols-4">
        <LimitMetric state={limit} />
        <Metric
          label="Active Balance"
          labelClass="text-[var(--d-green)]"
          value={loan ? formatUGX(loan.offer!.quote.total_repayable) : formatUGX("0")}
          sub={loan ? "Repayments start after the money is sent" : "No active loan"}
          icon="banknote"
          iconBg="bg-[var(--d-mint)]"
        />
        <Metric
          label="Next Repayment"
          value={loan?.offer?.quote.instalments[0] ? formatUGX(loan.offer.quote.instalments[0].amount) : "—"}
          sub={
            loan?.offer?.quote.instalments[0]
              ? `Due on ${formatDate(loan.offer.quote.instalments[0].due_date)}`
              : "No repayments due"
          }
          icon="calendar-days"
          iconBg="bg-[var(--d-icon)]"
        />
        <CreditStatus />
      </section>

      <div className="grid gap-[16px] xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-[12px]">
          <CurrentLoan loan={loan} loading={apps.kind === "loading"} />
          <RepaymentSchedule loan={loan} />
        </div>
        <div className="flex min-w-0 flex-col gap-[14px]">
          {live ? <ApplicationStatus application={live} /> : null}
          <QuickActions />
          {!live ? <RecentActivity items={items} loading={apps.kind === "loading"} /> : null}
        </div>
      </div>
    </div>
  );
}

function Metric({
  label,
  labelClass = "",
  value,
  sub,
  icon,
  iconBg,
  children,
}: {
  label: string;
  labelClass?: string;
  value: string;
  sub?: React.ReactNode;
  icon: IconName;
  iconBg: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="d-metric">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-[8px]">
          <p className={`d-label ${labelClass}`}>{label}</p>
          <p className="text-[20px] font-bold text-[var(--d-value)]">{value}</p>
          {sub ? <p className="text-[13px] text-[var(--d-label)]">{sub}</p> : null}
        </div>
        <span className={`flex size-[50px] shrink-0 items-center justify-center rounded-full text-[#1a2e44] ${iconBg}`}>
          <Icon name={icon} size={24} />
        </span>
      </div>
      {children}
    </div>
  );
}

function LimitMetric({ state }: { state: Load<BorrowingLimit | null> }) {
  if (state.kind !== "loaded" || !state.data) {
    return (
      <Metric
        label="Available Limit"
        value={state.kind === "loading" ? "…" : "—"}
        sub={state.kind === "loading" ? "Loading" : "Your limit appears after your first application"}
        icon="wallet"
        iconBg="bg-[var(--d-mint)]"
      />
    );
  }
  const limit = state.data;
  const top = limit.levels.length ? limit.levels[limit.levels.length - 1]!.limit : limit.limit;
  const percent = Math.round((Number(limit.limit) / Math.max(Number(top), 1)) * 100);
  return (
    <Link href="/loans" className="block rounded-[10px]" data-testid="limit-metric">
      <Metric
        label="Available Limit"
        value={formatUGX(limit.limit)}
        sub={limit.status === "frozen" ? "On hold for now" : <span className="font-bold">of {formatUGX(top)}</span>}
        icon="wallet"
        iconBg="bg-[var(--d-mint)]"
      >
        <div className="mt-auto flex items-center gap-[10px] pt-1">
          <div
            className="d-track flex-1"
            role="progressbar"
            aria-label="Limit compared with the highest level"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div className="d-fill" style={{ width: `${percent}%` }} />
          </div>
          <span className="text-[12px] text-[var(--d-label)]">{percent}%</span>
        </div>
      </Metric>
    </Link>
  );
}

function CreditStatus() {
  return (
    <div className="d-metric flex-row justify-between">
      <div className="flex flex-col gap-[9px]">
        <p className="d-label">Credit Status</p>
        <p className="text-[20px] font-bold text-[var(--d-value)]">Not rated yet</p>
        <p className="text-[13px] text-[var(--d-label)]">Builds as you repay on time</p>
      </div>
      <svg width="86" height="52" viewBox="0 0 86 52" aria-hidden="true" className="mt-6 shrink-0">
        <path d="M8 46a35 35 0 0 1 70 0" fill="none" stroke="var(--d-icon)" strokeWidth="8" strokeLinecap="round" />
      </svg>
    </div>
  );
}

function CurrentLoan({ loan, loading }: { loan: ApplicationView | null; loading: boolean }) {
  return (
    <section aria-labelledby="current-loan" className="d-card flex flex-col gap-[16px] p-[14px]">
      <h2 id="current-loan" className="d-title">
        Current Loan
      </h2>
      <div className="flex flex-col gap-[18px] sm:flex-row">
        <div className="flex h-[138px] w-full shrink-0 flex-col items-center justify-center gap-2 rounded-[10px] bg-[var(--d-soft)] text-[var(--d-heading)] sm:w-[110px]">
          <Icon name="banknote" size={36} />
          <span className="text-[26px]">UGX</span>
        </div>
        {loan?.offer ? (
          <div className="flex min-w-0 flex-1 flex-col gap-[8px] pt-[6px]">
            <div className="flex items-start justify-between gap-3">
              <p className="d-title">Loan of {formatUGX(loan.offer.quote.principal)}</p>
              <span className="d-badge bg-[var(--d-due-bg)] text-[var(--d-due)]">Awaiting payout</span>
            </div>
            <p className="text-[12px] text-[var(--d-label)]">
              Application {loan.id.slice(0, 8).toUpperCase()} · Applied on {formatDate(loan.submitted_at)}
            </p>
            <dl className="grid grid-cols-2 gap-3 pt-[10px] sm:grid-cols-4">
              <Term label="Loan Amount" value={formatUGX(loan.offer.quote.principal)} />
              <Term label="You receive" value={formatUGX(loan.offer.quote.amount_received)} />
              <Term
                label={`Interest (${loan.offer.quote.interest_basis === "flat" ? "flat" : "reducing"})`}
                value={`${loan.offer.quote.monthly_interest_rate}% a month`}
              />
              <Term label="Tenure" value={formatTerm(loan.offer.quote.term, loan.offer.quote.term_unit)} />
            </dl>
            <div className="flex flex-col gap-[6px] pt-[10px]">
              <div className="flex justify-between text-[12px]">
                <span className="text-[var(--d-label)]">Progress</span>
                <span className="font-bold text-[var(--d-green)]">0% repaid</span>
              </div>
              <div className="d-track">
                <div className="d-fill w-0" />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-3">
            <p className="d-title">{loading ? "Loading…" : "No active loan yet"}</p>
            {loading ? null : (
              <>
                <p className="text-[13px] text-[var(--d-label)]">
                  When you accept a loan offer, its amount, interest and progress show here.
                </p>
                <Link href="/apply" className="d-soft-button self-start">
                  Apply for a loan
                </Link>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Term({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-[6px]">
      <dt className="text-[11px] text-[var(--d-label)]">{label}</dt>
      <dd className="text-[13px] font-bold text-[var(--d-value)]">{value}</dd>
    </div>
  );
}

function RepaymentSchedule({ loan }: { loan: ApplicationView | null }) {
  const quote = loan?.offer?.quote ?? null;
  return (
    <section aria-labelledby="schedule" className="d-card flex flex-col gap-[13px] p-[14px]">
      <h2 id="schedule" className="d-title">
        Repayment Schedule
      </h2>
      {quote ? (
        <>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Instalments">
            <table className="w-full min-w-[460px] text-left">
              <thead>
                <tr className="text-[11px] text-[var(--d-label)]">
                  <th scope="col" className="py-1 pl-[6px] font-normal">Instalment</th>
                  <th scope="col" className="py-1 font-normal">Due Date</th>
                  <th scope="col" className="py-1 font-normal">Amount (UGX)</th>
                  <th scope="col" className="py-1 font-normal">Status</th>
                  <th scope="col" className="py-1 font-normal">Progress</th>
                </tr>
              </thead>
              <tbody className="text-[13px] text-[var(--d-value)]">
                {quote.instalments.slice(0, 4).map((row) => (
                  <tr key={row.number} className="h-[34px]">
                    <td className="pl-[6px]">{row.number}</td>
                    <td>{formatDate(row.due_date)}</td>
                    <td>{formatUGX(row.amount).replace(/^\D+/, "")}</td>
                    <td>
                      <span className="d-badge bg-[var(--d-next-bg)] text-[var(--d-next)]">Upcoming</span>
                    </td>
                    <td>
                      <span className="flex items-center gap-[10px]">
                        <span className="d-track w-[80px]" />
                        <span className="text-[12px]">0%</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] bg-[var(--d-sum-bg)] px-[12px] py-[6px]">
            <p className="flex items-center gap-[9px] text-[14px] font-bold text-[var(--d-sum)]">
              <Icon name="calendar-clock" size={18} />
              Total Repayable: {formatUGX(quote.total_repayable)}
            </p>
            <Link href={`/applications/${loan!.id}`} className="d-soft-button">
              View Full Schedule
            </Link>
          </div>
        </>
      ) : (
        <p className="py-6 text-center text-[13px] text-[var(--d-label)]">
          Your repayment schedule shows here after you accept a loan offer.
        </p>
      )}
    </section>
  );
}

type Tracker = { label: string; status: string; tone: "done" | "now" | "wait" | "stop"; date?: string };

function trackerFor(app: ApplicationView): Tracker[] {
  const reviewDone = app.status !== "submitted" && app.status !== "in_review";
  const approved = app.status === "approved" || app.status === "offer_accepted";
  return [
    { label: "Application", status: "Completed", tone: "done", date: formatDate(app.submitted_at) },
    {
      label: "Review",
      status: reviewDone ? "Completed" : app.status === "submitted" ? "Starting soon" : "In progress",
      tone: reviewDone ? "done" : "now",
    },
    {
      label: "Approval",
      status: approved ? "Offer ready" : app.status === "rejected" ? "Not approved" : "Pending",
      tone: approved ? "done" : app.status === "rejected" ? "stop" : "wait",
    },
    { label: "Disbursement", status: "Pending", tone: "wait" },
  ];
}

const TONE: Record<Tracker["tone"], { icon: IconName; dot: string; text: string }> = {
  done: { icon: "check", dot: "bg-[#7fe5a8] border-[#7fe5a8] text-[#1a2e44]", text: "text-[var(--d-green)]" },
  now: { icon: "clock", dot: "bg-[#f5c882] border-[#7fe5a8] text-[#1a2e44]", text: "text-[var(--d-label)]" },
  wait: { icon: "hourglass", dot: "bg-[#1a2e44] border-[#526577] text-white", text: "text-[var(--d-amber)]" },
  stop: { icon: "circle-x", dot: "bg-[#1a2e44] border-[#526577] text-white", text: "text-[var(--d-label)]" },
};

function ApplicationStatus({ application }: { application: ApplicationView }) {
  const steps = trackerFor(application);
  const badge = statusLabel(application.status);
  return (
    <section aria-labelledby="application-status" className="d-card flex flex-col gap-[14px] p-[18px]">
      <h2 id="application-status" className="d-title">
        Application Status
      </h2>
      <Link href={`/applications/${application.id}`} className="flex items-center gap-[10px] rounded-[12px]">
        <span className="flex h-[52px] w-[51px] shrink-0 items-center justify-center rounded-[12px] bg-[var(--d-icon)] text-[var(--d-heading)]">
          <Icon name="file-check-2" size={25} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[6px]">
          <span className="text-[14px] font-bold text-[var(--d-value)]">Loan of {formatUGX(application.amount)}</span>
          <span className="text-[12px] text-[var(--d-label)]">Applied on {formatDate(application.submitted_at)}</span>
        </span>
        <span className="d-badge bg-[var(--d-due-bg)] text-[var(--d-due)]">{badge.label}</span>
        <Icon name="chevron-right" size={16} className="text-[var(--d-label)]" />
      </Link>
      <ol className="relative grid grid-cols-4 pt-[10px]" aria-label="Application progress">
        <span aria-hidden="true" className="absolute top-[19px] right-[12%] left-[12%] h-[2px] bg-[#526577]" />
        {steps.map((step) => {
          const tone = TONE[step.tone];
          return (
            <li
              key={step.label}
              aria-current={step.tone === "now" ? "step" : undefined}
              className="relative flex flex-col items-center gap-[6px] text-center"
            >
              <span className={`flex size-[22px] items-center justify-center rounded-full border-[3px] ${tone.dot}`}>
                <Icon name={tone.icon} size={12} />
              </span>
              <span className="pt-1 text-[11px] font-bold text-[var(--d-value)]">{step.label}</span>
              <span className={`text-[12px] ${tone.text}`}>{step.status}</span>
              {step.date ? <span className="text-[11px] text-[var(--d-label)]">{step.date}</span> : null}
            </li>
          );
        })}
      </ol>
      <Link href="/loans" className="d-soft-button w-full">
        View All Applications
      </Link>
    </section>
  );
}

const ACTIONS: { href: string; title: string; sub: string; icon: IconName; bg: string; color: string }[] = [
  { href: "/apply", title: "Apply for Loan", sub: "Explore borrowing options", icon: "file-plus-2", bg: "bg-[#e6f8ed]", color: "text-[#148453]" },
  { href: "/pay", title: "Make a Repayment", sub: "Pay an instalment", icon: "calendar-check", bg: "bg-[#fff2de]", color: "text-[#c27a12]" },
  { href: "/loans", title: "Loan Statement", sub: "View or download statement", icon: "file-down", bg: "bg-[#e8f1ff]", color: "text-[#3b6fd8]" },
];

function QuickActions() {
  return (
    <section
      aria-labelledby="quick-actions"
      className="flex flex-col gap-[10px] rounded-[10px] border border-[var(--d-qa-line)] bg-[var(--d-qa-card)] p-[14px]"
    >
      <h2 id="quick-actions" className="text-[17px] font-bold text-[var(--d-qa-title)]">
        Quick Actions
      </h2>
      <ul className="flex flex-col gap-[8px]">
        {ACTIONS.map((action) => (
          <li key={action.href}>
            <Link
              href={action.href}
              className="flex h-[62px] items-center gap-[13px] rounded-[12px] border border-[var(--d-qa-item-line)] bg-[var(--d-qa-item)] px-[9px] shadow-[0px_2px_7px_0px_rgba(20,43,56,0.05)] transition-colors duration-150 hover:brightness-[0.98] motion-reduce:transition-none"
              style={{ fontFamily: "var(--font-inter)" }}
            >
              <span className={`flex size-[44px] shrink-0 items-center justify-center rounded-[11px] ${action.bg} ${action.color}`}>
                <Icon name={action.icon} size={24} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[14px] font-semibold text-[var(--d-qa-title)]">{action.title}</span>
                <span className="text-[12px] text-[var(--d-qa-sub)]">{action.sub}</span>
              </span>
              <span className="flex size-[31px] shrink-0 items-center justify-center rounded-full bg-black/5 text-[var(--d-qa-title)] dark:bg-white/10">
                <Icon name="chevron-right" size={16} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Activity = { key: string; title: string; at: string; amount: string; icon: IconName; green: boolean };

function activityOf(items: ApplicationView[]): Activity[] {
  const events: Activity[] = [];
  for (const app of items) {
    events.push({
      key: `${app.id}-s`,
      title: "Loan application submitted",
      at: app.submitted_at,
      amount: formatUGX(app.amount),
      icon: "file-text",
      green: false,
    });
    if (app.decision) {
      const approved = app.decision.outcome === "approve";
      events.push({
        key: `${app.id}-d`,
        title: approved ? "Loan approved" : "Application not approved",
        at: app.decision.decided_at,
        amount: formatUGX(app.amount),
        icon: approved ? "circle-check" : "circle-x",
        green: approved,
      });
    }
    if (app.offer?.accepted_at) {
      events.push({
        key: `${app.id}-a`,
        title: "Offer accepted",
        at: app.offer.accepted_at,
        amount: formatUGX(app.offer.quote.principal),
        icon: "arrow-up",
        green: true,
      });
    }
  }
  return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
}

const activityTime = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
  timeZone: "Africa/Kampala",
});

function RecentActivity({ items, loading }: { items: ApplicationView[]; loading: boolean }) {
  const events = activityOf(items);
  return (
    <section
      aria-labelledby="recent-activity"
      className="d-card flex flex-col gap-[6px] rounded-[13px] p-[14px]"
      style={{ fontFamily: "var(--font-inter)" }}
    >
      <div className="flex items-center justify-between">
        <h2 id="recent-activity" className="text-[15px] font-semibold text-[var(--d-heading)]">
          Recent Activity
        </h2>
        <Link
          href="/loans"
          className="rounded-[12px] bg-[#f1f6f5] px-[10px] py-[6px] text-[11px] font-semibold text-[#526577] dark:bg-white/10 dark:text-[var(--d-act-sub)]"
        >
          View All <span aria-hidden="true">→</span>
        </Link>
      </div>
      {events.length === 0 ? (
        <p className="py-4 text-[13px] text-[var(--d-act-sub)]">
          {loading ? "Loading…" : "Nothing yet. Your applications and payments will show here."}
        </p>
      ) : (
        <ul className="divide-y divide-[#edf1f3] dark:divide-white/10">
          {events.map((event) => (
            <li key={event.key} className="flex items-center gap-[11px] py-[8px]">
              <span
                className={`flex size-[32px] shrink-0 items-center justify-center rounded-full ${
                  event.green ? "bg-[#e6f8ed] text-[#148453]" : "bg-[#eef2f5] text-[#526577]"
                }`}
              >
                <Icon name={event.icon} size={18} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[13px] font-semibold text-[var(--d-heading)]">{event.title}</span>
                <span className="text-[12px] text-[var(--d-act-sub)]">{activityTime.format(new Date(event.at))}</span>
              </span>
              <span className="text-[12px] font-semibold text-[var(--d-heading)]">{event.amount}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
