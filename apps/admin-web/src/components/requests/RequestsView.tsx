"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { can } from "@/lib/roles";
import type { IdentityTab, QueueView } from "@/lib/views";

import { badgeText, useNavCounts } from "../shell/NavCounts";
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
  const counts = useNavCounts();
  // The tab switches at once; the URL follows (and a new URL from outside wins).
  const [current, setCurrent] = useState(tab);
  const [fromUrl, setFromUrl] = useState(tab);
  if (fromUrl !== tab) {
    setFromUrl(tab);
    setCurrent(tab);
  }
  const apps = can(me.roles, "applications");
  const ids = can(me.roles, "identityReviews");
  const tabs = [
    ...(apps ? [{ value: "applications" as const, label: "Loan applications", count: counts.openApplications ? badgeText(counts.openApplications) : null }] : []),
    ...(ids
      ? [{ value: "id-checks" as const, label: "ID checks", count: counts.pendingIdentities?.count ? badgeText(counts.pendingIdentities.count, counts.pendingIdentities.more) : null }]
      : []),
  ];

  return (
    <>
      <PageHeader title="Requests" description="Loan applications and ID checks waiting for staff. Open one to review it and decide." />
      <Tabs
        value={current}
        onValueChange={(next) => {
          setCurrent(next as RequestsTab);
          router.push(next === "applications" ? "/requests" : `/requests?tab=${next}`, { scroll: false });
        }}
        className="gap-6"
      >
        {tabs.length > 1 ? (
          <TabsList className="h-11 max-w-full justify-start overflow-x-auto overflow-y-hidden [scrollbar-width:none] rounded-full bg-card p-1 shadow-soft ring-1 ring-border group-data-horizontal/tabs:h-11">
            {tabs.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="rounded-full px-4 data-active:bg-brand-deep data-active:text-brand-deep-foreground dark:data-active:bg-brand-deep dark:data-active:text-brand-deep-foreground">
                {t.label}
                {t.count ? (
                  <span className="rounded-full bg-muted px-1.5 text-xs font-semibold tabular-nums text-muted-foreground">
                    {t.count}
                    <span className="sr-only"> waiting</span>
                  </span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
        ) : null}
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
