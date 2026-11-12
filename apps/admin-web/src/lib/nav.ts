import type { Role } from "@lendwise/api-types";
import { Banknote, House, Inbox, MessagesSquare, Settings, UsersRound, type LucideIcon } from "lucide-react";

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
}

/**
 * A top-level menu entry: either one page (`link`) or a group of pages (`items`). The console has
 * exactly six (docs/design/admin-redesign-plan.md, "Navigation").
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

export const NAV: NavSection[] = [
  {
    key: "home",
    group: "main",
    label: "Home",
    icon: House,
    link: { href: "/", label: "Home", roles: ACCESS.metrics, keywords: "dashboard overview today" },
  },
  {
    key: "requests",
    group: "main",
    label: "Requests",
    icon: Inbox,
    link: {
      href: "/requests",
      label: "Requests",
      // One page for both kinds of work; its tabs filter by role.
      roles: [...new Set([...ACCESS.applications, ...ACCESS.identityReviews])],
      keywords: "loan applications queue review approve decide id checks identity kyc verify nin national id",
      badge: "requests",
      kinds: {
        applications: { label: "Loan applications", href: "/requests" },
        "id-checks": { label: "ID checks", href: "/requests?tab=id-checks" },
      },
    },
  },
  {
    key: "loans",
    group: "main",
    label: "Loans",
    icon: Banknote,
    items: [
      { href: "/loans", label: "All loans", roles: LOAN_READERS, keywords: "loan book balances schedules payout" },
      { href: "/payments", label: "Payments", roles: LOAN_READERS, keywords: "payouts repayments mobile money card money not sent" },
      { href: "/collections", label: "Late payers", roles: LOAN_READERS, keywords: "overdue arrears late days collections" },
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
      { href: "/products", label: "Products", roles: ACCESS.products, keywords: "loan products terms rates publish" },
      { href: "/limits", label: "Borrowing limits", roles: ACCESS.limitPolicies, keywords: "limit policy levels borrower credit" },
      { href: "/staff", label: "Staff", roles: ACCESS.staff, keywords: "team invite roles accounts" },
      { href: "/audit-log", label: "Audit log", roles: AUDIT_READERS, keywords: "audit trail actions history" },
      { href: "/portfolio", label: "Reports", roles: PORTFOLIO_READERS, keywords: "portfolio loan book lent paid back owed late" },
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

const ALL_LINKS = flatten(NAV);

/** Whether a link is the current page or one of its detail pages. Home matches only "/". */
export function isLinkActive(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function currentLink(pathname: string): SectionLink | undefined {
  return ALL_LINKS.filter((l) => isLinkActive(l.href, pathname)).sort((a, b) => b.href.length - a.href.length)[0];
}

/** The page name for the current path ("Console" when nothing matches). */
export function pageTitle(pathname: string): string {
  return currentLink(pathname)?.label ?? "Console";
}

export interface Crumb {
  label: string;
  /** Absent for the current page and for group names, which are not pages. */
  href?: string;
}

/**
 * Breadcrumbs for the header: group, page, then the record on a detail page.
 * "/loans/l-7" gives Loans › All loans › l-7; "/customers" gives Customers; a page with `kinds`
 * adds the kind: "/requests/applications/app-7" gives Requests › Loan applications › app-7.
 */
export function breadcrumbsFor(pathname: string): Crumb[] {
  const link = currentLink(pathname);
  if (!link) return [{ label: "Console" }];
  const trail: Crumb[] = link.section === link.label ? [] : [{ label: link.section }];
  const rest = link.href === "/" ? "" : pathname.slice(link.href.length + 1);
  const [first, second] = rest.split("/");
  if (!first) return [...trail, { label: link.label }];
  const kind = link.kinds && Object.hasOwn(link.kinds, first) ? link.kinds[first] : undefined;
  if (kind) {
    const crumbs: Crumb[] = [...trail, { label: link.label, href: link.href }];
    return second ? [...crumbs, { label: kind.label, href: kind.href }, { label: decoded(second) }] : [...crumbs, { label: kind.label }];
  }
  return [...trail, { label: link.label, href: link.href }, { label: decoded(first) }];
}

function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    // A malformed escape: show it as typed.
    return segment;
  }
}
