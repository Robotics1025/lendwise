"use client";

import { ROLE_LABELS, staffRolesOf } from "@/lib/roles";

import { Icon } from "../Icon";
import { ThemeSwitcher } from "../ThemeToggle";
import { useMe } from "./MeContext";
import { SignOutButton } from "./SignOutButton";

export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Avatar, name and caret; opens profile, theme and log out. A native <details> disclosure. */
export function AccountMenu() {
  const me = useMe();
  const name = me.display_name ?? me.email ?? me.id;
  const initials = initialsOf(me.display_name);
  return (
    <details className="group relative">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full py-1 pl-1 pr-2 text-text transition-colors hover:bg-surface-raised [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-mint to-[#7be3a8] text-sm font-bold text-brand-navy ring-2 ring-surface shadow-1">
          {initials || <Icon name="user" size={20} />}
        </span>
        <span className="hidden max-w-36 truncate text-sm font-semibold lg:inline">{me.display_name ?? me.email}</span>
        <span className="sr-only">Your account</span>
        <Icon name="chevron-down" size={16} className="text-text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="menu-pop absolute right-0 z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-[14px] border border-line bg-surface p-4 text-text shadow-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Profile</p>
        <p className="mt-1 truncate font-semibold" title={name}>
          {name}
        </p>
        {me.email && me.email !== name ? <p className="truncate text-sm text-text-muted">{me.email}</p> : null}
        <ul aria-label="Your roles" className="mt-2 flex flex-wrap gap-1.5">
          {staffRolesOf(me.roles).map((r) => (
            <li key={r} className="rounded-chip bg-surface-raised px-2.5 py-0.5 text-xs font-medium ring-1 ring-line">
              {ROLE_LABELS[r]}
            </li>
          ))}
        </ul>
        <p className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wide text-text-muted">Theme</p>
        <ThemeSwitcher tone="light" />
        <div className="mt-4 border-t border-line pt-3">
          <SignOutButton />
        </div>
      </div>
    </details>
  );
}
