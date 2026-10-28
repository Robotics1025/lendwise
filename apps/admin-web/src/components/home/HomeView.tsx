"use client";

import type { OriginationMetrics } from "@zenka/api-types";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { getMetrics, type ApiFailure } from "@/lib/client-api";
import { navFor } from "@/lib/nav";

import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "../StateViews";
import { KpiTile } from "./KpiTile";
import { SubmittedChart } from "./SubmittedChart";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; metrics: OriginationMetrics };

function greeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Kampala" }).format(now));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** Home v0 (plan C5): origination KPIs from GET /v1/origination/metrics and shortcuts for the role. */
export function HomeView() {
  const me = useMe();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [hello, setHello] = useState("Hello");

  const fetchMetrics = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await getMetrics();
    setLoad(result.ok ? { kind: "loaded", metrics: result.data } : { kind: "error", error: result });
  }, []);
  useEffect(() => {
    setHello(greeting(new Date()));
    void fetchMetrics();
  }, [fetchMetrics]);

  const first = (me.display_name ?? "").trim().split(/\s+/)[0];
  const shortcuts = navFor(me.roles)
    .flatMap((g) => g.items)
    .filter((i) => i.phase === "mvp" && i.href !== "/");

  return (
    <>
      <PageHeader title={`${hello}${first ? `, ${first}` : ""}`} lead="Origination at a glance. Figures come from the lending service and refresh when you reload." />

      {load.kind === "loading" ? <LoadingState label="Loading metrics…" rows={3} /> : null}
      {load.kind === "error" && load.error.status === 403 ? (
        <EmptyState icon="lock" title="Metrics aren't available for your role">
          Use the shortcuts below.
        </EmptyState>
      ) : null}
      {load.kind === "error" && load.error.status !== 403 ? <ErrorState error={load.error} onRetry={() => void fetchMetrics()} title="Couldn't load the metrics" /> : null}

      {load.kind === "loaded" ? (
        <div className="space-y-6">
          <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiTile icon="inbox" label="Open applications" value={load.metrics.open_applications} detail="Submitted or in review" />
            <KpiTile
              icon="triangle-alert"
              tone={load.metrics.sla_breaches > 0 ? "danger" : "neutral"}
              label="SLA breaches"
              value={load.metrics.sla_breaches}
              detail={load.metrics.sla_breaches > 0 ? <Link href="/applications?view=open" className="link">Open the queue</Link> : "None overdue"}
            />
            <KpiTile icon="circle-check" label="Approval rate (30 days)" value={load.metrics.approval_rate_30d} unit="%" detail="Approved out of decided" />
            <KpiTile
              icon="clock"
              label="Median time to decision (30 days)"
              value={load.metrics.median_hours_to_decision_30d}
              unit="h"
              detail={load.metrics.p90_hours_to_decision_30d !== null ? `90% decided within ${load.metrics.p90_hours_to_decision_30d} h` : undefined}
            />
          </section>
          <section aria-labelledby="chart-heading" className="card">
            <h2 id="chart-heading" className="card-title">
              Applications submitted per day
            </h2>
            {load.metrics.submitted_per_day.length === 0 ? (
              <p className="text-text-muted">No submissions in this period yet.</p>
            ) : (
              <SubmittedChart days={load.metrics.submitted_per_day} />
            )}
          </section>
        </div>
      ) : null}

      {shortcuts.length > 0 ? (
        <section aria-labelledby="shortcuts-heading" className="mt-6">
          <h2 id="shortcuts-heading" className="card-title">
            Go to
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {shortcuts.map((s) => (
              <li key={s.href}>
                <Link href={s.href} className="card flex min-h-16 items-center gap-3 font-semibold hover:border-brand-green-text">
                  <Icon name={s.icon} size={22} className="text-brand-green-text" />
                  {s.label}
                  <Icon name="chevron-right" size={18} className="ml-auto text-text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
