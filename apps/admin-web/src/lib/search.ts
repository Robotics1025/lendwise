import type { ApplicationView, Role, StaffRole } from "@lendwise/api-types";

import { money } from "./format";
import { linksFor } from "./nav";

export interface SearchResult {
  group: "Pages" | "Applications" | "Customers";
  title: string;
  detail?: string;
  href: string;
}

const APPLICATION_ID = /^[A-Za-z0-9_-]{3,128}$/;

/** Roles that may search borrowers (GET /v1/customers). */
export const CUSTOMER_READERS: readonly StaffRole[] = ["loan_officer", "credit_manager", "operations", "auditor"];
/** The contract caps `query` at 100 characters. */
const CUSTOMER_QUERY_MAX = 100;

/**
 * Top-bar search: console pages this role can open, then applications whose id contains the
 * query (from the loaded open queue), then a direct "Open application <id>" jump for any
 * id-shaped query, so an id from a phone call or email always works. For roles that can read
 * customers, any query also offers "Search customers", which opens /customers?query=… (name,
 * phone, email or the end of a NIN; the backend does the matching).
 */
export function search(
  query: string,
  roles: readonly Role[],
  applications: readonly ApplicationView[],
  canOpenApplications: boolean,
  canSearchCustomers = false,
): SearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const pages: SearchResult[] = linksFor(roles)
    .filter((i) => `${i.label} ${i.section} ${i.keywords ?? ""}`.toLowerCase().includes(q))
    .map((i) => ({ group: "Pages", title: i.label, detail: i.section === i.label ? undefined : i.section, href: i.href }));
  const raw = query.trim();
  const customers: SearchResult[] =
    canSearchCustomers && raw.length <= CUSTOMER_QUERY_MAX
      ? [{ group: "Customers", title: `Search customers for “${raw}”`, detail: "Name, phone, email or NIN", href: `/customers?query=${encodeURIComponent(raw)}` }]
      : [];
  if (!canOpenApplications) return [...pages, ...customers];

  const matches: SearchResult[] = applications
    .filter((a) => a.id.toLowerCase().includes(q))
    .slice(0, 6)
    .map((a) => ({
      group: "Applications",
      title: a.id,
      detail: `${money(a.amount)} · ${a.status.replace("_", " ")}`,
      href: `/requests/applications/${encodeURIComponent(a.id)}`,
    }));
  const jump: SearchResult[] = [];
  if (APPLICATION_ID.test(raw) && !matches.some((m) => m.title === raw)) {
    jump.push({ group: "Applications", title: `Open application “${raw}”`, detail: "Go to this id", href: `/requests/applications/${encodeURIComponent(raw)}` });
  }
  return [...pages, ...matches, ...customers, ...jump];
}
