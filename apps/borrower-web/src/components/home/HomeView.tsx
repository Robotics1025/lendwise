"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MoneyText, StatusChip, formatDate } from "@lendwise/ui";
import type { ApplicationView, IdentityStatus } from "@/lib/api-types";
import { listMyApplications } from "@/lib/client-api";
import { formatTerm } from "@/lib/format";
import { newestFirst, statusLabel } from "@/lib/status";
import { formatUgMobile, mobileMoneyProvider } from "@/lib/mobile-money";
import { useReasonTexts } from "@/lib/use-reason-texts";
import { Icon } from "../Icon";
import { IdentityBanner } from "../identity/IdentityBanner";
import { ApplicationCard } from "./ApplicationCard";
import { BorrowingLimitCard } from "./BorrowingLimitCard";
import { WelcomeArt } from "./WelcomeArt";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string; needsSignIn: boolean }
  | { kind: "loaded"; items: ApplicationView[]; nextCursor: string | null };

/**
 * Dashboard: greeting, the current application, loan history, the mobile money line and quick
 * actions. Applications come from GET /v1/me/loan-applications (never local storage); nothing is
 * shown that the backend does not hold (no invented balances or payment counts).
 */
export function HomeView({
  now = new Date(),
  firstName = "",
  mobileMoneyNumber = null,
  identityStatus = null,
  variant = "home",
}: {
  /** "loans": the My Loans page, without the welcome hero (the dashboard is DashboardView). */
  variant?: "home" | "loans";
  now?: Date;
  firstName?: string;
  mobileMoneyNumber?: string | null;
  /** From Me; a banner shows until identity is verified. */
  identityStatus?: IdentityStatus | null;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const result = await listMyApplications();
    if (result.ok) {
      setState({ kind: "loaded", items: result.data.items, nextCursor: result.data.next_cursor });
    } else {
      setState({ kind: "error", message: result.message, needsSignIn: result.status === 401 });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadMore(cursor: string) {
    setLoadingMore(true);
    const result = await listMyApplications(cursor);
    setLoadingMore(false);
    if (!result.ok) return;
    setState((current) =>
      current.kind === "loaded"
        ? { kind: "loaded", items: [...current.items, ...result.data.items], nextCursor: result.data.next_cursor }
        : current,
    );
  }

  const sorted = state.kind === "loaded" ? newestFirst(state.items) : [];
  const featured = sorted[0] ?? null;
  const reasons = useReasonTexts(featured?.decision ?? null);

  return (
    <div className="space-y-6">
      {variant === "loans" ? (
        <h1 className="page-title">My Loans</h1>
      ) : (
      <section
          aria-labelledby="welcome-heading"
          className="relative overflow-hidden rounded-card border border-line bg-gradient-to-br from-mint-wash via-surface to-surface shadow-1"
        >
          <div className="flex items-center gap-4 p-5 sm:p-7">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-brand-green-text">Your loan overview</p>
              <h1 id="welcome-heading" className="page-title mt-1">
                {firstName ? `Welcome back, ${firstName}!` : "Welcome back!"}
              </h1>
              <p className="mt-2 max-w-md text-text-muted">
                See where your application stands, check what a new loan would cost, and know every fee
                before you accept.
              </p>
              <Link href="/apply" className="btn-primary mt-5">
                <Icon name="plus" size={20} />
                Apply for a new loan
              </Link>
            </div>
            <WelcomeArt className="hidden w-56 shrink-0 text-brand-navy sm:block md:w-72 dark:text-text" />
          </div>
        </section>
      )}

      <IdentityBanner status={identityStatus} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-6">
          <div aria-live="polite" aria-busy={state.kind === "loading"}>
            {state.kind === "loading" ? <HomeSkeleton /> : null}

            {state.kind === "error" ? (
              <div className="alert-error space-y-3" role="alert">
                <p>{state.message}</p>
                {state.needsSignIn ? (
                  <Link href="/signin" className="link">
                    Sign in again
                  </Link>
                ) : (
                  <button type="button" className="btn-secondary" onClick={() => void load()}>
                    <Icon name="refresh-cw" size={18} />
                    Try again
                  </button>
                )}
              </div>
            ) : null}

            {state.kind === "loaded" && featured ? (
              <ApplicationCard application={featured} reasons={reasons} now={now} />
            ) : null}

            {state.kind === "loaded" && !featured ? <CheckCostCard /> : null}
          </div>

          {state.kind === "loaded" && sorted.length > 0 ? (
            <section aria-labelledby="history-heading" className="card">
              <h2 id="history-heading" className="text-lg font-semibold">
                Loan history
              </h2>
              <table className="mt-3 w-full text-left text-sm">
                <thead className="text-text-muted">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-3 font-medium">Amount</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Status</th>
                    <th scope="col" className="hidden py-2 pr-3 font-medium sm:table-cell">Date</th>
                    <th scope="col" className="py-2 text-right font-medium">
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((app) => {
                    const status = statusLabel(app.status);
                    return (
                      <tr key={app.id} className="border-b border-line last:border-0">
                        <td className="py-3 pr-3 font-semibold">
                          <MoneyText amount={app.amount} />
                          <span className="block text-xs font-normal text-text-muted">
                            {formatTerm(app.term, app.term_unit)}
                          </span>
                        </td>
                        <td className="py-3 pr-3">
                          <StatusChip tone={status.tone} label={status.label} />
                        </td>
                        <td className="hidden py-3 pr-3 text-text-muted sm:table-cell">
                          {formatDate(app.submitted_at)}
                        </td>
                        <td className="py-3 text-right">
                          <Link
                            href={`/applications/${encodeURIComponent(app.id)}`}
                            className="link inline-flex min-h-11 items-center"
                          >
                            View<span className="sr-only"> application of {formatDate(app.submitted_at)}</span>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {state.nextCursor ? (
                <button
                  type="button"
                  className="btn-secondary mt-4"
                  disabled={loadingMore}
                  onClick={() => void loadMore(state.nextCursor!)}
                >
                  {loadingMore ? "Loading…" : "Show more"}
                </button>
              ) : null}
            </section>
          ) : null}
        </div>

        <div className="min-w-0 space-y-6">
          <BorrowingLimitCard />
          <MobileMoneyCard number={mobileMoneyNumber} />
          <QuickActions />
          <TrustNotes />
        </div>
      </div>
    </div>
  );
}

function MobileMoneyCard({ number }: { number: string | null }) {
  const provider = number ? mobileMoneyProvider(number) : null;
  return (
    <section aria-labelledby="momo-heading" className="card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="momo-heading" className="text-lg font-semibold">
            {provider && provider !== "Mobile money" ? `${provider} status` : "Mobile money"}
          </h2>
          {number ? <StatusChip tone="success" label="Connected" className="mt-3" /> : null}
        </div>
        {provider ? <ProviderLogo provider={provider} /> : null}
      </div>
      {number ? (
        <>
          <p className="mt-4 text-lg font-semibold tabular-nums">{formatUgMobile(number)}</p>
          <p className="text-sm text-text-muted">Your loan is sent to this number</p>
        </>
      ) : (
        <p className="mt-2 text-text-muted">Add the number in your name that your loan should be sent to.</p>
      )}
      <div className="mt-3 flex justify-end">
        <Link href="/profile#mobile-money" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          Manage
          <Icon name="arrow-right" size={18} />
        </Link>
      </div>
    </section>
  );
}

/** The network's own logo, on its brand tile so it reads in light and dark themes. */
function ProviderLogo({ provider }: { provider: string }) {
  if (provider === "Airtel Money") {
    return (
      <span className="flex h-16 w-20 shrink-0 items-center justify-center rounded-button bg-white p-2 ring-1 ring-line">
        {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG */}
        <img src="/brands/airtel.svg" alt="Airtel Money" width={56} height={52} className="h-full w-auto" />
      </span>
    );
  }
  if (provider === "MTN MoMo") {
    return (
      <span className="flex h-16 w-20 shrink-0 items-center justify-center rounded-button bg-[#FFCB05] p-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG */}
        <img src="/brands/mtn.svg" alt="MTN MoMo" width={60} height={30} className="w-full" />
      </span>
    );
  }
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-mint-wash text-brand-green-text">
      <Icon name="smartphone" size={22} />
    </span>
  );
}

const QUICK_ACTIONS = [
  { href: "/pay", label: "Make a payment", icon: "smartphone" },
  { href: "/loans", label: "View schedule", icon: "calendar-check" },
  { href: "/help", label: "Get help", icon: "life-buoy" },
] as const;

function QuickActions() {
  return (
    <section aria-labelledby="quick-heading" className="card">
      <h2 id="quick-heading" className="text-lg font-semibold">
        Quick actions
      </h2>
      <ul className="mt-4 grid grid-cols-3 gap-3">
        {QUICK_ACTIONS.map((action) => (
          <li key={action.href}>
            <Link
              href={action.href}
              className="group flex h-full min-h-28 flex-col items-center justify-center gap-2.5 rounded-button border border-line bg-surface px-2 py-4 text-center text-sm font-semibold shadow-1 transition duration-150 hover:-translate-y-0.5 hover:border-brand-green-text hover:shadow-2 active:translate-y-0 active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none"
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-mint-wash text-brand-green-text transition-colors duration-150 group-hover:bg-brand-mint group-hover:text-brand-navy">
                <Icon name={action.icon} size={22} />
              </span>
              {action.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CheckCostCard() {
  return (
    <section aria-labelledby="check-cost-title" className="card overflow-hidden p-0 sm:p-0">
      <div className="on-dark bg-brand-navy p-5 text-white sm:p-6">
        <h2 id="check-cost-title" className="text-xl font-semibold">
          Check your loan cost
        </h2>
        <p className="mt-2 text-text-on-dark-muted">
          Choose an amount and a term and see exactly what you would repay, in shillings, before you
          apply. Checking is free and does not commit you to anything.
        </p>
        <Link href="/apply" className="btn btn-mint mt-5 w-full sm:w-auto">
          Check your loan cost
          <Icon name="arrow-right" size={20} />
        </Link>
      </div>
      <p className="px-5 py-4 text-sm text-text-muted sm:px-6">
        You have no applications yet. When you apply, its progress appears here.
      </p>
    </section>
  );
}

function TrustNotes() {
  return (
    <ul className="grid gap-3 px-1 text-sm text-text-muted">
      <li className="flex items-start gap-2">
        <Icon name="key-round" size={20} className="mt-0.5 shrink-0 text-brand-green-text" />
        We never ask for your Mobile Money PIN.
      </li>
      <li className="flex items-start gap-2">
        <Icon name="shield-check" size={20} className="mt-0.5 shrink-0 text-brand-green-text" />
        We never contact your family or friends about your loan.
      </li>
    </ul>
  );
}

function HomeSkeleton() {
  return (
    <div>
      <p className="sr-only">Loading your applications…</p>
      <div className="card space-y-4" aria-hidden="true">
        <div className="h-6 w-2/3 animate-pulse rounded bg-surface-raised" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-surface-raised" />
        <div className="h-24 animate-pulse rounded bg-surface-raised" />
      </div>
    </div>
  );
}
