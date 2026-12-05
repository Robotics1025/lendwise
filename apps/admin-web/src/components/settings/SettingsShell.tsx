"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Icon, type IconName } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

export const SETTINGS: { group: string; items: { href: string; label: string; icon: IconName }[] }[] = [
  {
    group: "ACCOUNT",
    items: [
      { href: "/settings/profile", label: "My profile", icon: "customers" },
      { href: "/settings/security", label: "Security", icon: "verify" },
      { href: "/settings/notifications", label: "Notifications", icon: "bell" },
    ],
  },
  {
    group: "WORKSPACE",
    items: [
      { href: "/settings/general", label: "General", icon: "settings" },
      { href: "/settings/team", label: "Team management", icon: "user-add" },
      { href: "/settings/roles", label: "Roles & permissions", icon: "security-user" },
      { href: "/settings/privacy", label: "Privacy", icon: "security-user" },
      { href: "/settings/activity", label: "Activity history", icon: "activity" },
      { href: "/settings/integrations", label: "Integrations", icon: "card" },
    ],
  },
];

/** Figma "Settings workspace": a 260 px white menu beside the page. */
export function SettingsShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="-mx-4 -mb-10 -mt-8 flex min-h-[calc(100dvh-98px)] flex-col md:-mx-8 md:flex-row lg:-mx-16">
      <nav aria-label="Settings" className="shrink-0 border-b border-[#e7e5ed] bg-surface px-6 pb-6 pt-6 md:w-[260px] md:border-b-0 md:border-r">
        <p className="text-2xl font-semibold text-ink">Settings</p>
        {SETTINGS.map((g) => (
          <div key={g.group} className="mt-2">
            <p className="pb-2 pt-2 text-[11px] text-ink-2">{g.group}</p>
            <ul className="grid gap-2">
              {g.items.map((i) => {
                const active = path === i.href;
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      aria-current={active ? "page" : undefined}
                      className={cn("flex h-11 items-center gap-3 rounded-lg px-3 text-sm", active ? "bg-lavender-100 font-medium text-brand" : "text-ink hover:bg-canvas")}
                    >
                      <Icon name={i.icon} className="size-5" />
                      {i.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="min-w-0 flex-1 px-4 pb-10 pt-10 md:px-10">{children}</div>
    </div>
  );
}

/** Settings page title and the white card under it. */
export function SettingsPage({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <>
      <h1 className="text-[40px] font-bold leading-tight text-ink">{title}</h1>
      <p className="mt-2 text-sm text-ink-2">{description}</p>
      <div className="mt-6">{children}</div>
    </>
  );
}

export function SettingsCard({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("lw-rise rounded-3xl border border-line bg-surface p-6", className)}>{children}</section>;
}
