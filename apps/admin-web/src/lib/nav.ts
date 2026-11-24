import type { Role } from "@lendwise/api-types";
import { Banknote, House, MessagesSquare, Settings, UsersRound, type LucideIcon } from "lucide-react";

import { PORTFOLIO_READERS } from "./portfolio";
import { ACCESS, hasAny } from "./roles";
import { AUDIT_READERS, CUSTOMER_READERS, LOAN_READERS } from "./servicing";
import { SUPPORT_READERS } from "./support";

/** Which pending-work count badges a link (from NavCounts). */
export type NavBadge = "applications" | "identity" | "requests" | "support";

/** One page in the menu. */
export interface NavLink {
  href: string;
  label: string;
  roles: readonly Role[];
  /** Words the header search also matches. */
  keywords?: string;
  badge?: NavBadge;
  /**
   * Record pages that live under this page by kind, keyed by the first path segment after
   * `href`: "/requests/id-checks/acc-1" shows Requests › ID checks › acc-1.
   */
  kinds?: Record<string, { label: string; href: string }>;
  /** The page that lists the rest of its section (Settings). */
  overview?: boolean;
}

/**
 * A top-level menu entry: either one page (`link`) or a group of pages (`items`). The console has
 * five: Home, Loans (with new requests), Customers, Chats, Settings.
 */
export interface NavSection {
  key: string;
  label: string;
  /** Which labelled block of the menu it sits in. */
  group: "main" | "others";
  icon: LucideIcon;
  link?: NavLink;
  items?: NavLink[];
}

/** Everyone who can open at least one settings page. */
const SETTINGS_READERS: readonly Role[] = [...new Set<Role>([...ACCESS.products, ...ACCESS.limitPolicies, ...ACCESS.staff, ...AUDIT_READERS, ...PORTFOLIO_READERS])];

export const NAV: NavSection[] = [
  {
    key: "home",
    group: "main",
    label: "Home",
    icon: House,
    link: { href: "/", label: "Home", roles: ACCESS.metrics, keywords: "dashboard overview today" },
  },
  {
    key: "loans",
    group: "main",
    label: "Loans",
    icon: Banknote,
    items: [
      { href: "/loans", label: "All loans", roles: LOAN_READERS, keywords: "loan book balances schedules payout money not sent repaying paid off" },
      {
        href: "/requests",
        label: "New requests",
        // Loan applications and ID checks. Decisions are meant to become automatic; until the
        // backend decides on its own, staff still approve here.
        roles: [...new Set([...ACCESS.applications, ...ACCESS.identityReviews])],
        keywords: "loan applications requests queue review approve decide id checks identity kyc verify nin national id",
        badge: "requests",
        kinds: {
          applications: { label: "Loan applications", href: "/requests" },
          "id-checks": { label: "ID checks", href: "/requests?tab=id-checks" },
        },
      },
      { href: "/loans?tab=payments", label: "Payments", roles: LOAN_READERS, keywords: "payouts repayments mobile money card" },
      { href: "/loans?tab=late", label: "Late payers", roles: LOAN_READERS, keywords: "overdue arrears late days collections" },
    ],
  },
  {
    key: "customers",
    group: "main",
    label: "Customers",
    icon: UsersRound,
    link: { href: "/customers", label: "Customers", roles: CUSTOMER_READERS, keywords: "borrowers phone nin email" },
  },
  {
    key: "chats",
    group: "main",
    label: "Chats",
    icon: MessagesSquare,
    link: { href: "/chats", label: "Chats", roles: SUPPORT_READERS, keywords: "support help messages borrower questions inbox", badge: "support" },
  },
  {
    key: "settings",
    group: "others",
    label: "Settings",
    icon: Settings,
    items: [
      { href: "/settings", label: "All settings", roles: SETTINGS_READERS, keywords: "settings overview", overview: true },
      { href: "/settings/products", label: "Products", roles: ACCESS.products, keywords: "loan products terms rates publish" },
      { href: "/settings/limits", label: "Borrowing limits", roles: ACCESS.limitPolicies, keywords: "limit policy levels borrower credit" },
      { href: "/settings/staff", label: "Staff", roles: ACCESS.staff, keywords: "team invite roles accounts" },
      { href: "/settings/audit-log", label: "Audit log", roles: AUDIT_READERS, keywords: "audit trail actions history" },
      { href: "/settings/reports", label: "Reports", roles: PORTFOLIO_READERS, keywords: "portfolio loan book lent paid back owed late" },
    ],
  },
];

/** The menu this person may use: links they cannot open are dropped, then empty groups. */
export function navFor(roles: readonly Role[]): NavSection[] {
  return NAV.flatMap((section) => {
    if (section.link) return hasAny(roles, section.link.roles) ? [section] : [];
    const items = (section.items ?? []).filter((i) => hasAny(roles, i.roles));
    return items.length ? [{ ...section, items }] : [];
  });
}

type SectionLink = NavLink & { section: string };

function flatten(sections: NavSection[]): SectionLink[] {
  return sections.flatMap((s) => (s.link ? [{ ...s.link, section: s.label }] : (s.items ?? []).map((i) => ({ ...i, section: s.label }))));
}

/** Every page this person may open, with the menu section it sits in. */
export function linksFor(roles: readonly Role[]): SectionLink[] {
  return flatten(navFor(roles));
}

/** The pages of one menu section this person may open, without its overview (for the Settings page). */
export function sectionPagesFor(roles: readonly Role[], key: string): NavLink[] {
  return (navFor(roles).find((s) => s.key === key)?.items ?? []).filter((i) => !i.overview);
}

const ALL_LINKS = flatten(NAV);

/**
 * How well a link matches where we are: -1 for no match, else higher for a longer path and for
 * each query parameter it pins (`/loans?tab=late` beats `/loans` on the Late payers tab).
 */
function matchScore(href: string, pathname: string, search: string): number {
  const [path, query = ""] = href.split("?");
  if (path === "/") return pathname === "/" ? 1 : -1;
  if (pathname !== path && !pathname.startsWith(`${path}/`)) return -1;
  const here = new URLSearchParams(search);
  const wanted = [...new URLSearchParams(query)];
  if (wanted.some(([k, v]) => here.get(k) !== v)) return -1;
  return path.length * 10 + wanted.length;
}

function currentLink(pathname: string, search = ""): SectionLink | undefined {
  let best: SectionLink | undefined;
  let score = -1;
  for (const link of ALL_LINKS) {
    const s = matchScore(link.href, pathname, search);
    if (s > score) {
      best = link;
      score = s;
    }
  }
  return best;
}

/**
 * Whether a link is the current page or one of its detail pages. Home matches only "/"; when two
 * links share a path, the one whose query matches the address wins.
 */
export function isLinkActive(href: string, pathname: string, search = ""): boolean {
  if (matchScore(href, pathname, search) < 0) return false;
  const best = currentLink(pathname, search);
  return !best || best.href === href;
}

/** The page name for the current path ("Console" when nothing matches). */
export function pageTitle(pathname: string, search = ""): string {
  const link = currentLink(pathname, search);
  if (!link) return "Console";
  return link.overview ? link.section : link.label;
}

export interface Crumb {
  label: string;
  /** Absent for the current page and for group names that have no page. */
  href?: string;
}

/**
 * Breadcrumbs for the header: group, page, then the record on a detail page.
 * "/loans/l-7" gives Loans › All loans › l-7; "/customers" gives Customers; a page with `kinds`
 * adds the kind: "/requests/applications/app-7" gives Requests › Loan applications › app-7;
 * "/settings/staff" gives Settings (a link to the overview) › Staff.
 */
export function breadcrumbsFor(pathname: string, search = ""): Crumb[] {
  const link = currentLink(pathname, search);
  if (!link) return [{ label: "Console" }];
  if (link.overview) return [{ label: link.section }];
  const overview = ALL_LINKS.find((l) => l.overview && l.section === link.section);
  const trail: Crumb[] = link.section === link.label ? [] : [overview ? { label: link.section, href: overview.href } : { label: link.section }];
  const path = link.href.split("?")[0];
  const rest = path === "/" ? "" : pathname.slice(path.length + 1);
  const [first, second] = rest.split("/");
  if (!first) return [...trail, { label: link.label }];
  const kind = link.kinds && Object.hasOwn(link.kinds, first) ? link.kinds[first] : undefined;
  if (kind) {
    const crumbs: Crumb[] = [...trail, { label: link.label, href: path }];
    return second ? [...crumbs, { label: kind.label, href: kind.href }, { label: decoded(second) }] : [...crumbs, { label: kind.label }];
  }
  return [...trail, { label: link.label, href: path }, { label: decoded(first) }];
}

function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    // A malformed escape: show it as typed.
    return segment;
  }
}
