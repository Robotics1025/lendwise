"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { isActive, navFor } from "@/lib/nav";

import { Icon } from "../Icon";
import { useMe } from "./MeContext";

export const NAV_ITEM = "flex min-h-11 w-full items-center gap-3 rounded-button px-3 text-[0.95rem] font-medium transition-colors duration-150";

/** Grouped, role-aware navigation for the dark frame (the sidebar and the phone drawer share it). */
export function NavList({ onNavigate, testId }: { onNavigate?: () => void; testId?: string }) {
  const pathname = usePathname() ?? "/";
  const me = useMe();
  return (
    <nav aria-label="Main" data-testid={testId} className="px-3 pt-2">
      {navFor(me.roles).map((group) => (
        <div key={group.title ?? "main"} className="mb-5">
          {group.title ? <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-white/65">{group.title}</p> : null}
          <ul className="space-y-1">
            {group.items.map((item) => {
              const active = isActive(item, pathname);
              const soon = item.phase !== "mvp";
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`${NAV_ITEM} ${active ? "bg-white/12 text-white ring-1 ring-white/15" : "text-white/80 hover:bg-white/6 hover:text-white"}`}
                  >
                    <Icon name={item.icon} size={20} className={active ? "text-brand-mint" : ""} />
                    <span className="flex-1">{item.label}</span>
                    {soon ? <span className="rounded-chip border border-white/30 px-2 py-0.5 text-[0.7rem] font-semibold text-white/80">Soon</span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
