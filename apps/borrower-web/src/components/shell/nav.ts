import type { IconName } from "../Icon";

export interface NavItem {
  href: string;
  label: string;
  /** Shorter label for the five phone tabs. */
  shortLabel: string;
  icon: IconName;
  /** Other path prefixes that belong to this destination. */
  matches: string[];
}

/** Dashboard · My loans · Repayments · Profile · Support. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", shortLabel: "Home", icon: "house", matches: ["/apply", "/applications"] },
  { href: "/loans", label: "My loans", shortLabel: "Loans", icon: "wallet", matches: [] },
  { href: "/pay", label: "Repayments", shortLabel: "Repay", icon: "calendar-check", matches: [] },
  { href: "/profile", label: "Profile", shortLabel: "Profile", icon: "user", matches: ["/verify-identity"] },
  { href: "/help", label: "Support", shortLabel: "Support", icon: "life-buoy", matches: [] },
];

/** Desktop sidebar, as in the Figma dashboard: Overview, Apply for Loan, My Loans, Repayments, Profile. */
export const RAIL_ITEMS: NavItem[] = [
  { href: "/", label: "Overview", shortLabel: "Home", icon: "layout-dashboard", matches: ["/applications"] },
  { href: "/apply", label: "Apply for Loan", shortLabel: "Apply", icon: "file-plus-2", matches: [] },
  { href: "/loans", label: "My Loans", shortLabel: "Loans", icon: "briefcase-business", matches: [] },
  { href: "/pay", label: "Repayments", shortLabel: "Repay", icon: "calendar-days", matches: [] },
  { href: "/profile", label: "Profile", shortLabel: "Profile", icon: "user-round", matches: ["/verify-identity"] },
];

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.href === "/") {
    return pathname === "/" || item.matches.some((m) => pathname === m || pathname.startsWith(`${m}/`));
  }
  return [item.href, ...item.matches].some((m) => pathname === m || pathname.startsWith(`${m}/`));
}
