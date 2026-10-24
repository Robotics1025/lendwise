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

/** The side rail groups the same destinations: money first, then account. */
export const NAV_GROUPS: { title: string | null; items: NavItem[] }[] = [
  { title: null, items: NAV_ITEMS.slice(0, 3) },
  { title: "Account", items: NAV_ITEMS.slice(3) },
];

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.href === "/") {
    return pathname === "/" || item.matches.some((m) => pathname === m || pathname.startsWith(`${m}/`));
  }
  return [item.href, ...item.matches].some((m) => pathname === m || pathname.startsWith(`${m}/`));
}
