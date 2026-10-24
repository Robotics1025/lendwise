"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { ApplicationView } from "@/lib/api-types";
import { getApplication } from "@/lib/client-api";
import { formatDateTime, formatTerm } from "@/lib/format";
import { formatUGX } from "@/lib/money";
import { forgetApplication, rememberApplication } from "@/lib/recent-applications";
import { StatusBadge } from "./StatusBadge";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; data: ApplicationView; refreshedAt: Date }
  | { kind: "error"; status: number | undefined; message: string };

export function ApplicationDetails({
  id,
  borrowerId,
  justSubmitted,
}: {
  id: string;
  borrowerId: string;
  justSubmitted: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    const result = await getApplication(id);
    if (result.ok) {
      rememberApplication(borrowerId, result.data.id);
      setState({ kind: "loaded", data: result.data, refreshedAt: new Date() });
    } else {
      setState({ kind: "error", status: result.status, message: result.message });
    }
    setRefreshing(false);
  }, [id, borrowerId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      {justSubmitted ? (
        <p className="alert-success" role="status">
          Your application was submitted. We will review it and show the decision here.
        </p>
      ) : null}

      <div aria-live="polite" aria-busy={state.kind === "loading"}>
        {state.kind === "loading" ? <p className="hint">Loading application…</p> : null}

        {state.kind === "error" ? (
          <div className="alert-error" role="alert">
            <p>{state.message}</p>
            {state.status === 404 ? (
              <button
                type="button"
                className="btn-secondary mt-3"
                onClick={() => {
                  forgetApplication(borrowerId, id);
                  router.push("/applications");
                }}
              >
                Remove from my list
              </button>
            ) : null}
            {state.status === 401 ? (
              <p className="mt-2">
                <Link className="link" href="/dev-sign-in">
                  Go to dev sign-in
                </Link>
              </p>
            ) : null}
          </div>
        ) : null}

        {state.kind === "loaded" ? (
          <article className="card space-y-4" aria-labelledby="application-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="application-heading" className="text-lg font-semibold">
                {formatUGX(state.data.amount)} over {formatTerm(state.data.term_months)}
              </h2>
              <StatusBadge status={state.data.status} />
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              <Field label="Application id" value={<code className="break-all">{state.data.id}</code>} />
              <Field label="Submitted" value={formatDateTime(state.data.submitted_at)} />
              <Field
                label="Product"
                value={`${state.data.product_id} (version ${state.data.product_version})`}
              />
              <Field label="Currency" value={state.data.currency} />
            </dl>

            {state.data.decision ? (
              <section aria-labelledby="decision-heading" className="border-t border-slate-200 pt-4">
                <h3 id="decision-heading" className="font-semibold">
                  Decision
                </h3>
                <dl className="mt-2 grid grid-cols-1 gap-y-3">
                  <Field label="Reason" value={state.data.decision.reason} />
                  <Field label="Decided" value={formatDateTime(state.data.decision.decided_at)} />
                </dl>
                {state.data.status === "approved" ? (
                  <p className="hint mt-3">
                    Your loan offer, including the interest rate and all fees, will be shown before
                    you accept.
                  </p>
                ) : null}
              </section>
            ) : (
              <p className="hint">No decision yet. Check back later or refresh.</p>
            )}
          </article>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-secondary" onClick={() => void load()} disabled={refreshing}>
          {refreshing ? "Refreshing…" : "Refresh status"}
        </button>
        {state.kind === "loaded" ? (
          <span className="hint">Last checked {state.refreshedAt.toLocaleTimeString("en-UG")}</span>
        ) : null}
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
