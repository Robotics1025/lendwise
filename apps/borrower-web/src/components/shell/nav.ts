import type { IconName } from "../Icon";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Other path prefixes that belong to this destination. */
  matches: string[];
}

/** Home · Loans · Pay · Help (research §4.1). Profile lives behind the header avatar. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: "house", matches: ["/apply", "/applications"] },
  { href: "/loans", label: "Loans", icon: "wallet", matches: [] },
  { href: "/pay", label: "Pay", icon: "smartphone", matches: [] },
  { href: "/help", label: "Help", icon: "circle-help", matches: [] },
];

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.href === "/") {
    return pathname === "/" || item.matches.some((m) => pathname === m || pathname.startsWith(`${m}/`));
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
