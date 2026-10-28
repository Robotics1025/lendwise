"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { getMetrics, listIdentityReviews } from "@/lib/client-api";
import { can } from "@/lib/roles";

import { useMe } from "./MeContext";

/** Pending-work counts for the sidebar badges and the notifications menu. Unknown stays null. */
export interface NavCounts {
  openApplications: number | null;
  slaBreaches: number | null;
  /** Pending identities on the first page; `more` when the backend has another page. */
  pendingIdentities: { count: number; more: boolean } | null;
}

const EMPTY: NavCounts = { openApplications: null, slaBreaches: null, pendingIdentities: null };
const Ctx = createContext<NavCounts>(EMPTY);

export function NavCountsProvider({ children }: { children: ReactNode }) {
  const me = useMe();
  const [counts, setCounts] = useState<NavCounts>(EMPTY);
  const apps = can(me.roles, "applications");
  const ids = can(me.roles, "identityReviews");

  useEffect(() => {
    let alive = true;
    async function load() {
      const [metrics, identities] = await Promise.all([apps ? getMetrics() : null, ids ? listIdentityReviews("pending") : null]);
      if (!alive) return;
      setCounts({
        openApplications: metrics?.ok ? metrics.data.open_applications : null,
        slaBreaches: metrics?.ok ? metrics.data.sla_breaches : null,
        pendingIdentities: identities?.ok ? { count: identities.data.items.length, more: identities.data.next_cursor !== null } : null,
      });
    }
    void load();
    const timer = setInterval(() => void load(), 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [apps, ids]);

  return <Ctx.Provider value={counts}>{children}</Ctx.Provider>;
}

export function useNavCounts(): NavCounts {
  return useContext(Ctx);
}

export function badgeText(count: number, more = false): string {
  return more ? `${count}+` : count > 99 ? "99+" : String(count);
}
