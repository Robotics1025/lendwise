import type { IconName } from "@/components/ui/Icon";

export interface NavLink {
  label: string;
  href: string;
}
export interface NavSection {
  label: string;
  icon: IconName;
  href?: string;
  links?: NavLink[];
  badge?: "support";
}

/** The sidebar of the Figma "Navigation / Sidebar · Prototype routing" frames. */
export const NAV: NavSection[] = [
  { label: "Overview", icon: "overview", href: "/" },
  {
    label: "Loans",
    icon: "wallet-3",
    links: [
      { label: "Applications", href: "/applications" },
      { label: "All loans", href: "/loans" },
      { label: "Overdue loans", href: "/loans/overdue" },
      { label: "Payments", href: "/loans/payments" },
    ],
  },
  {
    label: "Customers",
    icon: "customers",
    links: [
      { label: "All customers", href: "/customers" },
      { label: "Customer activation", href: "/customers/activation" },
      { label: "Identity verification", href: "/customers/identity" },
    ],
  },
  {
    label: "Lending rules",
    icon: "settings",
    links: [
      { label: "Borrowing levels", href: "/lending/levels" },
      { label: "Loan terms", href: "/lending/terms" },
    ],
  },
  {
    label: "Support",
    icon: "message",
    badge: "support",
    links: [
      { label: "Messages", href: "/support" },
      { label: "Send message", href: "/support/send" },
    ],
  },
  { label: "Settings", icon: "settings", href: "/settings" },
];

/** The link that owns a path: the longest matching href. */
export function activeHref(pathname: string): string | null {
  const all = NAV.flatMap((s) => (s.links ?? []).map((l) => l.href).concat(s.href ? [s.href] : []));
  const hits = all.filter((h) => (h === "/" ? pathname === "/" : pathname === h || pathname.startsWith(`${h}/`)));
  return hits.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** "Customers > All customers" for the top bar. */
const SETTINGS_PAGES: Record<string, string> = {
  profile: "My profile",
  security: "Security",
  notifications: "Notifications",
  general: "General",
  team: "Team management",
  roles: "Roles & permissions",
  privacy: "Privacy",
  activity: "Activity history",
  integrations: "Integrations",
};

export function crumbsFor(pathname: string): { section: string; page: string } | null {
  const sub = /^\/settings\/([a-z]+)/.exec(pathname)?.[1];
  if (sub && SETTINGS_PAGES[sub]) return { section: "Settings", page: SETTINGS_PAGES[sub] };
  const href = activeHref(pathname);
  for (const s of NAV) {
    const link = s.links?.find((l) => l.href === href);
    if (link) return { section: s.label, page: link.label };
    if (s.href && s.href === href) return { section: "Workspace", page: s.label };
  }
  return null;
}
