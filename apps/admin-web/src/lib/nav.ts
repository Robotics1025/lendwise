import type { Role } from "@zenka/api-types";

import type { IconName } from "@/components/Icon";

import { ACCESS, hasAny } from "./roles";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** "mvp" items work today; phase 2/3 items render a Coming soon page. */
  phase: "mvp" | 2 | 3;
  roles: readonly Role[];
  /** Words the top-bar search also matches. */
  keywords?: string;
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
      { href: "/applications", label: "Applications", icon: "inbox", phase: "mvp", roles: ACCESS.applications, keywords: "queue loans review decide" },
      { href: "/id-checks", label: "ID checks", icon: "id-card", phase: "mvp", roles: ACCESS.identityReviews, keywords: "identity kyc verify nin" },
      { href: "/products", label: "Products", icon: "package", phase: "mvp", roles: ACCESS.products, keywords: "loan products terms rates publish" },
    ],
  },
  {
    title: "Admin",
    items: [{ href: "/staff", label: "Staff", icon: "users", phase: "mvp", roles: ACCESS.staff, keywords: "team invite roles accounts" }],
  },
  {
    title: "Coming soon",
    items: [
      { href: "/loans", label: "Loans", icon: "wallet", phase: 2, roles: ["loan_officer", "credit_manager", "operations", "auditor"] },
      { href: "/collections", label: "Collections", icon: "calendar-check", phase: 2, roles: ["credit_manager", "operations", "auditor"] },
      { href: "/payments", label: "Payments", icon: "banknote", phase: 2, roles: ["operations", "credit_manager", "auditor"] },
      { href: "/portfolio", label: "Portfolio", icon: "pie-chart", phase: 2, roles: ["credit_manager", "auditor", "admin"] },
      { href: "/customers", label: "Customers", icon: "user", phase: 3, roles: ["loan_officer", "credit_manager", "operations", "auditor"] },
      { href: "/audit-log", label: "Audit log", icon: "history", phase: 3, roles: ["auditor", "credit_manager", "admin"] },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** The nav groups this person may use; empty groups are dropped. */
export function navFor(roles: readonly Role[]): NavGroup[] {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => hasAny(roles, i.roles)) })).filter((g) => g.items.length > 0);
}

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.href === "/") return pathname === "/";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function comingSoon(href: string): NavItem {
  const item = NAV_ITEMS.find((i) => i.href === href && i.phase !== "mvp");
  if (!item) throw new Error(`no coming-soon nav item for ${href}`);
  return item;
}
