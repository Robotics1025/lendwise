"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MoneyText, StatusChip, formatDate } from "@zenka/ui";
import type { ApplicationView } from "@/lib/api-types";
import { listMyApplications } from "@/lib/client-api";
import { formatTerm } from "@/lib/format";
import { newestFirst, statusLabel } from "@/lib/status";
import { useReasonTexts } from "@/lib/use-reason-texts";
import { Icon } from "../Icon";
import { ApplicationCard } from "./ApplicationCard";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string; needsSignIn: boolean }
  | { kind: "loaded"; items: ApplicationView[]; nextCursor: string | null };

/** Home: the borrower's applications come from GET /v1/me/loan-applications (never local storage). */
export function HomeView({ now = new Date() }: { now?: Date }) {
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
      <h1 className="page-title">Home</h1>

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

      {state.kind === "loaded" && sorted.length > 1 ? (
        <section aria-labelledby="earlier-heading" className="space-y-3">
          <h2 id="earlier-heading" className="text-lg font-semibold">
            Earlier applications
          </h2>
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            {sorted.slice(1).map((app) => {
              const status = statusLabel(app.status);
              return (
                <li key={app.id}>
                  <Link
                    href={`/applications/${encodeURIComponent(app.id)}`}
                    className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-surface-raised"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">
                        <MoneyText amount={app.amount} /> over {formatTerm(app.term_months)}
                      </span>
                      <span className="block text-sm text-text-muted">
                        Submitted {formatDate(app.submitted_at)}
                      </span>
                    </span>
                    <StatusChip tone={status.tone} label={status.label} className="shrink-0" />
                  </Link>
                </li>
              );
            })}
          </ul>
          {state.nextCursor ? (
            <button
              type="button"
              className="btn-secondary"
              disabled={loadingMore}
              onClick={() => void loadMore(state.nextCursor!)}
            >
              {loadingMore ? "Loading…" : "Show more"}
            </button>
          ) : null}
        </section>
      ) : null}

      {state.kind === "loaded" && featured && featured.status !== "submitted" && featured.status !== "in_review" && featured.status !== "approved" ? (
        <p>
          <Link href="/apply" className="link inline-flex min-h-11 items-center">
            Check the cost of a new loan
          </Link>
        </p>
      ) : null}

      <TrustNotes />
    </div>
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
    <ul className="grid gap-3 text-sm text-text-muted sm:grid-cols-2">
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
