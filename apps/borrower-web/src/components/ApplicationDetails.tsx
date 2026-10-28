"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MoneyText, StatusChip, formatDate } from "@lendwise/ui";
import type { ApplicationView } from "@/lib/api-types";
import { getApplication } from "@/lib/client-api";
import { formatDateTime, formatTerm } from "@/lib/format";
import { statusLabel } from "@/lib/status";
import { useReasonTexts } from "@/lib/use-reason-texts";
import { Icon } from "./Icon";
import { ReasonList } from "./home/ReasonList";
import { StatusStepper } from "./home/StatusStepper";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; data: ApplicationView; refreshedAt: Date }
  | { kind: "error"; status: number | undefined; message: string };

/**
 * Application status. Shows only borrower-facing fields: never the officer id, the assignee or
 * the officer's internal note, even if a backend response were to include them.
 */
export function ApplicationDetails({ id, justSubmitted }: { id: string; justSubmitted: boolean }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    const result = await getApplication(id);
    if (result.ok) {
      setState({ kind: "loaded", data: result.data, refreshedAt: new Date() });
    } else {
      setState({ kind: "error", status: result.status, message: result.message });
    }
    setRefreshing(false);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const app = state.kind === "loaded" ? state.data : null;
  const reasons = useReasonTexts(app?.decision ?? null);

  return (
    <div className="space-y-6">
      {justSubmitted ? (
        <p className="alert-success flex items-start gap-2" role="status">
          <Icon name="circle-check" size={20} className="mt-0.5 shrink-0 text-brand-green-text" />
          Your application was sent. We will review it and show the decision here.
        </p>
      ) : null}

      <div aria-live="polite" aria-busy={state.kind === "loading"}>
        {state.kind === "loading" ? <p className="hint">Loading application…</p> : null}

        {state.kind === "error" ? (
          <div className="alert-error" role="alert">
            <p>{state.message}</p>
            {state.status === 401 ? (
              <p className="mt-2">
                <Link className="link" href="/signin">
                  Sign in again
                </Link>
              </p>
            ) : null}
          </div>
        ) : null}

        {app ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <article className="card space-y-5" aria-labelledby="application-heading">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 id="application-heading" className="text-lg font-semibold sm:text-xl">
                  <MoneyText amount={app.amount} /> over {formatTerm(app.term, app.term_unit)}
                </h2>
                <StatusChip {...statusLabel(app.status)} />
              </div>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                <Field label="Submitted" value={formatDateTime(app.submitted_at)} />
                <Field label="Reference" value={<code className="break-all text-sm">{app.id}</code>} />
              </dl>

              {app.status === "approved" && app.offer ? (
                <div className="rounded-card bg-mint-wash p-4">
                  <p className="eyebrow">Total to repay</p>
                  <p className="text-[2rem] font-bold leading-tight">
                    <MoneyText amount={app.offer.quote.total_repayable} />
                  </p>
                  <p className="mt-2 text-sm">Open until {formatDate(app.offer.expires_at)}.</p>
                  <Link
                    href={`/applications/${encodeURIComponent(app.id)}/offer`}
                    className="btn btn-mint mt-4 w-full sm:w-auto"
                  >
                    Review your offer
                    <Icon name="arrow-right" size={20} />
                  </Link>
                </div>
              ) : null}

              {app.status === "rejected" ? (
                <section aria-labelledby="decision-heading" className="border-t border-line pt-4">
                  <h3 id="decision-heading" className="font-semibold">
                    Why we could not offer a loan
                  </h3>
                  <div className="mt-2">
                    <ReasonList reasons={reasons} />
                  </div>
                </section>
              ) : null}

              {app.status === "offer_accepted" && app.offer?.accepted_at ? (
                <p>You accepted your offer on {formatDate(app.offer.accepted_at)}.</p>
              ) : null}
            </article>

            <section aria-labelledby="progress-heading" className="card">
              <h2 id="progress-heading" className="mb-4 font-semibold">
                Progress
              </h2>
              <StatusStepper status={app.status} />
            </section>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-secondary" onClick={() => void load()} disabled={refreshing}>
          <Icon name="refresh-cw" size={18} />
          {refreshing ? "Refreshing…" : "Refresh status"}
        </button>
        {state.kind === "loaded" ? (
          <span className="hint mt-0">Last checked {state.refreshedAt.toLocaleTimeString("en-UG")}</span>
        ) : null}
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
