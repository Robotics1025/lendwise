"use client";

import type { OriginationMetrics } from "@lendwise/api-types";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { getMetrics, listIdentityReviews, type ApiFailure } from "@/lib/client-api";
import { can } from "@/lib/roles";

import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";
import { badgeText } from "../shell/NavCounts";
import { ErrorState, LoadingState, PageHeader } from "../StateViews";
import { SectionCard, StatCard } from "../Stats";
import { SubmittedChart } from "./SubmittedChart";

type Load<T> = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; data: T };
type IdCounts = Record<"pending" | "verified" | "rejected", string | null>;

/** Count from the first page of a list ("25+" when the backend has another page); null if unknown. */
async function countOf(status: "pending" | "verified" | "rejected"): Promise<string | null> {
  const result = await listIdentityReviews(status);
  return result.ok ? badgeText(result.data.items.length, result.data.next_cursor !== null) : null;
}

/** Home (plan C5): KPI cards, section cards with linked stat rows, and submissions per day. */
export function HomeView() {
  const me = useMe();
  const seesIds = can(me.roles, "identityReviews");
  const seesApps = can(me.roles, "applications");
  const [metrics, setMetrics] = useState<Load<OriginationMetrics>>({ kind: "loading" });
  const [ids, setIds] = useState<IdCounts | null>(null);

  const fetchAll = useCallback(async () => {
    setMetrics({ kind: "loading" });
    const [m, pending, verified, rejected] = await Promise.all([
      getMetrics(),
      seesIds ? countOf("pending") : null,
      seesIds ? countOf("verified") : null,
      seesIds ? countOf("rejected") : null,
    ]);
    setMetrics(m.ok ? { kind: "loaded", data: m.data } : { kind: "error", error: m });
    if (seesIds) setIds({ pending, verified, rejected });
  }, [seesIds]);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const first = (me.display_name ?? "").trim().split(/\s+/)[0];

  return (
    <>
      <PageHeader
        title="Dashboard"
        lead={first ? `Welcome back, ${first}. Figures come from the lending service.` : undefined}
        actions={
          seesApps ? (
            <Link href="/applications?view=open" className="btn-outline btn-sm">
              <Icon name="inbox" size={18} />
              Open the queue
            </Link>
          ) : null
        }
      />

      {metrics.kind === "loading" ? <LoadingState label="Loading dashboard…" rows={4} /> : null}
      {metrics.kind === "error" ? <ErrorState error={metrics.error} onRetry={() => void fetchAll()} title="Couldn't load the dashboard" /> : null}

      {metrics.kind === "loaded" ? (
        <div className="space-y-6">
          <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard href="/applications?view=open" icon="inbox" tone="info" label="Open applications" value={metrics.data.open_applications} />
            <StatCard
              href="/applications?view=due"
              icon="triangle-alert"
              tone={metrics.data.sla_breaches > 0 ? "problem" : "good"}
              label="SLA breaches"
              value={metrics.data.sla_breaches}
            />
            {seesIds ? (
              <StatCard href="/id-checks?status=pending" icon="id-card" tone="pending" label="Pending ID checks" value={ids?.pending ?? null} />
            ) : (
              <StatCard href="/applications?view=decided" icon="clock" tone="pending" label="Median time to decision (30d)" value={metrics.data.median_hours_to_decision_30d} unit="h" />
            )}
            <StatCard href="/applications?view=decided" icon="circle-check" tone="good" label="Approval rate (30d)" value={metrics.data.approval_rate_30d} unit="%" />
          </section>

          <div className={`grid gap-6 ${seesIds ? "xl:grid-cols-2" : ""}`}>
            <SectionCard
              title="Applications"
              rows={[
                { href: "/applications?view=open", label: "Open applications", value: metrics.data.open_applications, icon: "inbox", tone: "info" },
                { href: "/applications?view=due", label: "Past the SLA", value: metrics.data.sla_breaches, icon: "triangle-alert", tone: metrics.data.sla_breaches > 0 ? "problem" : "good" },
                { href: "/applications?view=decided", label: "Median hours to decision (30d)", value: metrics.data.median_hours_to_decision_30d, unit: "h", icon: "clock", tone: "pending" },
                { href: "/applications?view=decided", label: "90% decided within (30d)", value: metrics.data.p90_hours_to_decision_30d, unit: "h", icon: "hourglass", tone: "info" },
              ]}
            />
            {seesIds ? (
              <SectionCard
                title="ID checks"
                rows={[
                  { href: "/id-checks?status=pending", label: "Waiting for review", value: ids?.pending ?? null, icon: "hourglass", tone: "pending" },
                  { href: "/id-checks?status=verified", label: "Verified", value: ids?.verified ?? null, icon: "shield-check", tone: "good" },
                  { href: "/id-checks?status=rejected", label: "Rejected", value: ids?.rejected ?? null, icon: "circle-x", tone: "problem" },
                  { href: "/id-checks?status=pending", label: "Oldest first in the queue", value: "Review", icon: "id-card", tone: "info" },
                ]}
              />
            ) : null}
          </div>

          <section aria-labelledby="chart-heading" className="card">
            <h2 id="chart-heading" className="card-title">
              Applications submitted per day
            </h2>
            {metrics.data.submitted_per_day.length === 0 ? <p className="text-text-muted">No submissions in this period yet.</p> : <SubmittedChart days={metrics.data.submitted_per_day} />}
          </section>
        </div>
      ) : null}
    </>
  );
}
