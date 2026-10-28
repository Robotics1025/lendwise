"use client";

import { ROLE_LABELS, staffRolesOf } from "@/lib/roles";

import { Icon } from "../Icon";
import { useMe } from "./MeContext";
import { SignOutButton } from "./SignOutButton";

export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Account behind the avatar: a native <details> disclosure (keyboard-operable, no JS needed). */
export function AccountMenu() {
  const me = useMe();
  const name = me.display_name ?? me.email ?? me.id;
  const initials = initialsOf(me.display_name);
  return (
    <details className="group relative">
      <summary
        className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full bg-brand-mint font-semibold text-brand-navy ring-2 ring-transparent hover:ring-white/60 [&::-webkit-details-marker]:hidden"
      >
        <span className="sr-only">Your account</span>
        {initials ? <span aria-hidden="true">{initials}</span> : <Icon name="user" size={22} />}
      </summary>
      <div className="absolute right-0 z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-card border border-line bg-surface p-4 text-text shadow-3">
        <p className="text-sm text-text-muted">Signed in as</p>
        <p className="truncate font-semibold" title={name}>
          {name}
        </p>
        {me.email && me.email !== name ? <p className="truncate text-sm text-text-muted">{me.email}</p> : null}
        <p className="mt-3 text-sm text-text-muted">Roles</p>
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {staffRolesOf(me.roles).map((r) => (
            <li key={r} className="rounded-chip bg-surface-raised px-2.5 py-0.5 text-xs font-medium ring-1 ring-line">
              {ROLE_LABELS[r]}
            </li>
          ))}
        </ul>
        <div className="mt-4">
          <SignOutButton />
        </div>
      </div>
    </details>
  );
}
