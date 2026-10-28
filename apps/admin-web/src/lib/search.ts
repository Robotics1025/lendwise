import type { ApplicationView, Role } from "@lendwise/api-types";

import { money } from "./format";
import { navFor } from "./nav";

export interface SearchResult {
  group: "Pages" | "Applications";
  title: string;
  detail?: string;
  href: string;
}

const APPLICATION_ID = /^[A-Za-z0-9_-]{3,128}$/;

/**
 * Top-bar search: console pages this role can open, then applications whose id contains the
 * query (from the loaded open queue), then a direct "Open application <id>" jump for any
 * id-shaped query, so an id from a phone call or email always works.
 */
export function search(query: string, roles: readonly Role[], applications: readonly ApplicationView[], canOpenApplications: boolean): SearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const pages: SearchResult[] = navFor(roles)
    .flatMap((g) => g.items)
    .filter((i) => `${i.label} ${i.keywords ?? ""}`.toLowerCase().includes(q))
    .map((i) => ({ group: "Pages", title: i.label, detail: i.phase === "mvp" ? undefined : "Coming soon", href: i.href }));
  if (!canOpenApplications) return pages;

  const matches: SearchResult[] = applications
    .filter((a) => a.id.toLowerCase().includes(q))
    .slice(0, 6)
    .map((a) => ({
      group: "Applications",
      title: a.id,
      detail: `${money(a.amount)} · ${a.status.replace("_", " ")}`,
      href: `/applications/${encodeURIComponent(a.id)}`,
    }));
  const raw = query.trim();
  if (APPLICATION_ID.test(raw) && !matches.some((m) => m.title === raw)) {
    matches.push({ group: "Applications", title: `Open application “${raw}”`, detail: "Go to this id", href: `/applications/${encodeURIComponent(raw)}` });
  }
  return [...pages, ...matches];
}
