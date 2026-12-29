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
    <div className="-mx-4 -mb-10 -mt-8 flex min-h-[calc(100dvh-64px)] flex-col md:-mx-8 md:min-h-[calc(100dvh-98px)] xl:-mx-16 xl:flex-row">
      <nav aria-label="Settings" className="shrink-0 border-b border-[#e7e5ed] bg-surface px-4 pb-4 pt-5 sm:px-6 xl:w-[260px] xl:border-b-0 xl:border-r xl:px-6 xl:pb-6 xl:pt-6">
        <p className="text-2xl font-semibold text-ink">Settings</p>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 xl:mt-0 xl:block xl:overflow-visible xl:pb-0">
          {SETTINGS.map((g) => (
            <div key={g.group} className="shrink-0 xl:mt-2 xl:shrink">
              <p className="hidden pb-2 pt-2 text-[11px] text-ink-2 xl:block">{g.group}</p>
              <ul className="flex gap-2 whitespace-nowrap xl:grid xl:gap-2">
                {g.items.map((i) => {
                  const active = path === i.href;
                  return (
                    <li key={i.href} className="shrink-0 xl:shrink">
                      <Link
                        href={i.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm xl:h-11 xl:gap-3",
                          active ? "bg-lavender-100 font-medium text-brand" : "text-ink hover:bg-canvas",
                        )}
                      >
                        <Icon name={i.icon} className="size-4 xl:size-5" />
                        {i.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>
      <div className="min-w-0 flex-1 px-4 pb-10 pt-6 sm:px-6 xl:px-10 xl:pt-10">{children}</div>
    </div>
  );
}

/** Settings page title and the white card under it. */
export function SettingsPage({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <>
      <h1 className="text-2xl font-bold leading-tight text-ink sm:text-3xl lg:text-[40px]">{title}</h1>
      <p className="mt-2 text-sm text-ink-2">{description}</p>
      <div className="mt-6">{children}</div>
    </>
  );
}

export function SettingsCard({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("lw-rise rounded-3xl border border-line bg-surface p-4 sm:p-6", className)}>{children}</section>;
}
