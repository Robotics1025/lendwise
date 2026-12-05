"use client";

import { useRouter } from "next/navigation";
import type { OriginationMetrics } from "@lendwise/api-types";
import { CircleCheck, Clock, FileText } from "lucide-react";
import { useEffect, useState } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { KpiCard } from "@/components/lw/kit";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { getMetrics } from "@/lib/client-api";
import { can } from "@/lib/roles";
import type { IdentityTab, QueueView } from "@/lib/views";

import { useMe } from "../shell/MeContext";
import { ApplicationList } from "./ApplicationList";
import { IdentityList } from "./IdentityList";

export type RequestsTab = "applications" | "id-checks";

/**
 * Requests: one page for the two kinds of work that wait on staff, as tabs. Each tab shows only
 * to roles that may open it; the tab, the application view and the ID status live in the URL.
 */
export function RequestsView({ tab, view, idStatus }: { tab: RequestsTab; view: QueueView; idStatus: IdentityTab }) {
  const me = useMe();
  const router = useRouter();
  // The tab switches at once; the URL follows (and a new URL from outside wins).
  const [current, setCurrent] = useState(tab);
  const [fromUrl, setFromUrl] = useState(tab);
  if (fromUrl !== tab) {
    setFromUrl(tab);
    setCurrent(tab);
  }
  const apps = can(me.roles, "applications");
  const ids = can(me.roles, "identityReviews");

  return (
    <>
      {current === "applications" ? (
        <PageHeader title="Loan applications" description="Review and manage customer loan requests." />
      ) : (
        <PageHeader title="Identity verification" description="Check customers' identity documents and record the outcome." />
      )}
      {current === "applications" && apps ? <ApplicationKpis /> : null}
      <Tabs
        value={current}
        onValueChange={(next) => {
          setCurrent(next as RequestsTab);
          router.push(next === "applications" ? "/requests" : `/requests?tab=${next}`, { scroll: false });
        }}
        className="gap-6"
      >
        {apps ? (
          <TabsContent value="applications">
            <ApplicationList key={view} view={view} />
          </TabsContent>
        ) : null}
        {ids ? (
          <TabsContent value="id-checks">
            <IdentityList key={idStatus} status={idStatus} />
          </TabsContent>
        ) : null}
      </Tabs>
    </>
  );
}

/** "Open applications", "Delayed applications" and "Approval rate (30 days)" (Figma). */
function ApplicationKpis() {
  const [metrics, setMetrics] = useState<OriginationMetrics | null | "error">(null);
  useEffect(() => {
    let live = true;
    void getMetrics().then((r) => {
      if (live) setMetrics(r.ok ? r.data : "error");
    });
    return () => {
      live = false;
    };
  }, []);
  const m = metrics === "error" ? null : metrics;
  const value = (pick: (d: OriginationMetrics) => string) => (metrics === "error" ? "—" : m ? pick(m) : null);
  return (
    <section aria-label="Application figures" className="mb-8 grid gap-6 md:grid-cols-3">
      <KpiCard featured icon={FileText} label="Open applications" value={value((d) => String(d.open_applications))} />
      <KpiCard icon={Clock} label="Delayed applications" value={value((d) => String(d.sla_breaches))} />
      <KpiCard icon={CircleCheck} label="Approval rate (30 days)" value={value((d) => (d.approval_rate_30d === null ? "—" : `${Math.round(Number(d.approval_rate_30d))}%`))} />
    </section>
  );
}
