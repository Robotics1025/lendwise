import type { Role } from "@lendwise/api-types";

import type { IconName } from "@/components/Icon";

import { PORTFOLIO_READERS } from "./portfolio";
import { ACCESS, hasAny } from "./roles";
import { AUDIT_READERS, CUSTOMER_READERS, LOAN_READERS } from "./servicing";
import { SUPPORT_READERS } from "./support";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** "mvp" items work today; a later phase is marked "Soon" in the menu. */
  phase: "mvp" | 2 | 3;
  roles: readonly Role[];
  /** Words the top-bar search also matches. */
  keywords?: string;
  /** Sub-pages shown in an accordion under the item. */
  children?: NavChild[];
  /** Which pending-work count to badge the item with. */
  badge?: "applications" | "identity" | "support";
}

export interface NavChild {
  href: string;
  label: string;
  roles?: readonly Role[];
}

export interface NavGroup {
  title: string | null;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: null,
    items: [{ href: "/", label: "Home", icon: "house", phase: "mvp", roles: ACCESS.metrics, keywords: "dashboard metrics overview" }],
  },
  {
    title: "Origination",
    items: [
      {
        href: "/applications",
        label: "Applications",
        icon: "inbox",
        phase: "mvp",
        roles: ACCESS.applications,
        keywords: "queue loans review decide",
        badge: "applications",
        children: [
          { href: "/applications?view=open", label: "All open" },
          { href: "/applications?view=mine", label: "My queue", roles: ACCESS.decideApplications },
          { href: "/applications?view=unassigned", label: "Unassigned" },
          { href: "/applications?view=due", label: "Due today" },
          { href: "/applications?view=decided", label: "Decided" },
        ],
      },
      {
        href: "/id-checks",
        label: "ID checks",
        icon: "id-card",
        phase: "mvp",
        roles: ACCESS.identityReviews,
        keywords: "identity kyc verify nin",
        badge: "identity",
        children: [
          { href: "/id-checks?status=pending", label: "Pending" },
          { href: "/id-checks?status=verified", label: "Verified" },
          { href: "/id-checks?status=rejected", label: "Rejected" },
        ],
      },
      { href: "/products", label: "Products", icon: "package", phase: "mvp", roles: ACCESS.products, keywords: "loan products terms rates publish" },
    ],
  },
  {
    title: "Credit",
    items: [
      {
        href: "/limits",
        label: "Borrowing limits",
        icon: "trending-up",
        phase: "mvp",
        roles: ACCESS.limitPolicies,
        keywords: "limit policy levels ladder borrower credit",
      },
      { href: "/portfolio", label: "Portfolio", icon: "pie-chart", phase: "mvp", roles: PORTFOLIO_READERS, keywords: "loan book outstanding overdue repaid" },
    ],
  },
  {
    title: "Servicing",
    items: [
      { href: "/loans", label: "Loans", icon: "wallet", phase: "mvp", roles: LOAN_READERS, keywords: "loan book balances schedules payout" },
      { href: "/payments", label: "Payments", icon: "banknote", phase: "mvp", roles: LOAN_READERS, keywords: "payouts repayments mobile money card reconcile" },
      { href: "/collections", label: "Collections", icon: "calendar-check", phase: "mvp", roles: LOAN_READERS, keywords: "overdue arrears late days" },
    ],
  },
  {
    title: "Service",
    items: [
      { href: "/customers", label: "Customers", icon: "user", phase: "mvp", roles: CUSTOMER_READERS, keywords: "borrowers customer 360 phone nin" },
      { href: "/support", label: "Support", icon: "life-buoy", phase: "mvp", roles: SUPPORT_READERS, keywords: "help tickets chat borrower questions inbox", badge: "support" },
    ],
  },
  {
    title: "Admin",
    items: [
      { href: "/staff", label: "Staff", icon: "users", phase: "mvp", roles: ACCESS.staff, keywords: "team invite roles accounts" },
      { href: "/audit-log", label: "Audit log", icon: "history", phase: "mvp", roles: AUDIT_READERS, keywords: "audit trail actions history" },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** The nav groups this person may use; empty groups are dropped. */
export function navFor(roles: readonly Role[]): NavGroup[] {
  return NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items
      .filter((i) => hasAny(roles, i.roles))
      .map((i) => (i.children ? { ...i, children: i.children.filter((c) => !c.roles || hasAny(roles, c.roles)) } : i)),
  })).filter((g) => g.items.length > 0);
}

/** Default value of each list page's filter parameter, so "/applications" counts as "All open". */
const DEFAULT_QUERY: Record<string, [string, string]> = { "/applications": ["view", "open"], "/id-checks": ["status", "pending"] };

/** Whether a submenu link is the current page (path and its one filter parameter). */
export function isChildActive(child: NavChild, pathname: string, search: URLSearchParams): boolean {
  const url = new URL(child.href, "http://x");
  if (url.pathname !== pathname) return false;
  const [key, fallback] = DEFAULT_QUERY[url.pathname] ?? ["", ""];
  return (search.get(key) ?? fallback) === url.searchParams.get(key);
}

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.href === "/") return pathname === "/";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** The nav label for the current page, shown in the top bar ("Console" when nothing matches). */
export function pageTitle(pathname: string): string {
  const item = NAV_ITEMS.filter((i) => isActive(i, pathname)).sort((a, b) => b.href.length - a.href.length)[0];
  return item?.label ?? "Console";
}
