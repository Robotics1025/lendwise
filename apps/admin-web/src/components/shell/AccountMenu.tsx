"use client";

import Link from "next/link";

import { Icon, type IconName } from "@/components/ui/Icon";

import { displayName, initials, roleLabel, useMe } from "./MeContext";
import { signOut } from "./signOut";
import { usePopover } from "./usePopover";

const LINKS: { label: string; icon: IconName; href: string }[] = [
  { label: "My profile", icon: "customers", href: "/settings/profile" },
  { label: "Settings", icon: "settings", href: "/settings" },
  { label: "Security", icon: "security-user", href: "/settings/security" },
];

/** Figma "Navigation / Profile" and its "Profile popover". */
export function AccountMenu() {
  const me = useMe();
  const name = displayName(me);
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
        aria-haspopup="menu"
        title="Open account menu"
        className={`flex items-center gap-3 rounded-2xl py-1.5 pl-1.5 pr-3 text-left transition-colors hover:bg-canvas ${open ? "bg-canvas" : ""}`}
        onClick={() => setOpen(!open)}
      >
        <span className="relative flex size-[50px] items-center justify-center rounded-full bg-lavender-100 text-base font-semibold text-brand">
          {initials(name)}
          <span className="absolute left-[38px] top-[38px] size-3 rounded-full border-2 border-white bg-green" />
        </span>
        <span className="hidden sm:grid">
          <span className="text-base font-medium text-ink">{name}</span>
          <span className="text-sm text-ink-2">{roleLabel(me)}</span>
        </span>
        <Icon name="arrow-down" className={`size-4 text-ink-2 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div
          role="menu"
          aria-label="Account"
          className="absolute right-0 top-[58px] z-50 flex w-72 flex-col gap-2 rounded-2xl border border-[#e7e5ed] bg-surface p-4 shadow-[0_8px_24px_rgba(0,0,0,0.12)]"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-full bg-lavender-100 text-[15px] font-semibold text-brand">{initials(name)}</span>
            <span className="grid min-w-0 gap-0.5">
              <span className="truncate text-[15px] font-semibold text-ink">{name}</span>
              <span className="text-xs text-ink-2">{roleLabel(me)}</span>
            </span>
          </div>
          <div className="h-px bg-[#e7e5ed]" />
          {LINKS.map((l) => (
            <Link key={l.href} role="menuitem" href={l.href} onClick={() => setOpen(false)} className="flex h-11 items-center gap-3 rounded-lg pl-3 text-sm font-medium text-ink hover:bg-canvas">
              <Icon name={l.icon} className="size-5" />
              {l.label}
            </Link>
          ))}
          <div className="h-px bg-[#e7e5ed]" />
          <button type="button" role="menuitem" onClick={() => void signOut()} className="flex h-11 items-center gap-3 rounded-lg pl-3 text-left text-sm font-medium text-[#c43b49] hover:bg-canvas">
            <Icon name="logout" className="size-5" />
            Log out
          </button>
        </div>
      ) : null}
    </div>
  );
}
