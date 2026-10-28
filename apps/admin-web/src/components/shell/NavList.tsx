"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { isActive, isChildActive, navFor, type NavItem } from "@/lib/nav";

import { Icon } from "../Icon";
import { useMe } from "./MeContext";
import { badgeText, useNavCounts } from "./NavCounts";

const ROW = "flex min-h-12 w-full items-center gap-3 px-5 text-[0.95rem] font-medium transition-colors duration-150";
const IDLE = "text-[var(--shell-muted)] hover:bg-shell-hover hover:text-white";
const ACTIVE = "bg-shell-active font-semibold text-shell-active-text";

/** Small square warning badge with a count; the count is in the link's accessible name too. */
function Badge({ text, label }: { text: string; label: string }) {
  return (
    <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-[3px] bg-badge px-1 text-xs font-bold text-badge-text">
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

function useBadge(item: NavItem): { text: string; label: string } | null {
  const counts = useNavCounts();
  if (item.badge === "applications" && counts.openApplications) {
    return { text: badgeText(counts.openApplications), label: `, ${counts.openApplications} open` };
  }
  if (item.badge === "identity" && counts.pendingIdentities && counts.pendingIdentities.count > 0) {
    const { count, more } = counts.pendingIdentities;
    return { text: badgeText(count, more), label: `, ${badgeText(count, more)} pending` };
  }
  return null;
}

function Item({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams() ?? new URLSearchParams();
  const id = useId();
  const badge = useBadge(item);
  const within = isActive(item, pathname);
  const [open, setOpen] = useState(within);
  useEffect(() => {
    if (within) setOpen(true);
  }, [within]);

  if (!item.children?.length) {
    const soon = item.phase !== "mvp";
    return (
      <li>
        <Link href={item.href} onClick={onNavigate} aria-current={within ? "page" : undefined} className={`${ROW} ${within ? ACTIVE : IDLE}`}>
          <Icon name={item.icon} size={20} />
          <span className="flex-1">{item.label}</span>
          {soon ? <span className="rounded-[3px] border border-current px-1.5 text-[0.7rem] font-semibold">Soon</span> : null}
          {badge ? <Badge {...badge} /> : null}
        </Link>
      </li>
    );
  }

  const childActive = item.children.some((c) => isChildActive(c, pathname, search));
  // On a detail page (e.g. /applications/app-1) no child matches: the parent carries the active block.
  const parentActive = within && (!childActive || !open);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-sub`}
        onClick={() => setOpen((o) => !o)}
        className={`${ROW} ${parentActive ? ACTIVE : IDLE}`}
      >
        <Icon name={item.icon} size={20} />
        <span className="flex-1 text-left">{item.label}</span>
        {badge ? <Badge {...badge} /> : null}
        <Icon name="chevron-down" size={18} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <ul id={`${id}-sub`} hidden={!open} className="bg-black/15 py-1">
        {item.children.map((child) => {
          const active = isChildActive(child, pathname, search);
          return (
            <li key={child.href}>
              <Link
                href={child.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 pl-[3.25rem] pr-5 text-sm transition-colors ${active ? ACTIVE : IDLE}`}
              >
                {child.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

/** Grouped, role-aware navigation (the fixed sidebar and the phone drawer share it). */
export function NavList({ onNavigate, testId }: { onNavigate?: () => void; testId?: string }) {
  const me = useMe();
  return (
    <nav aria-label="Main" data-testid={testId} className="py-2">
      {navFor(me.roles).map((group) => (
        <div key={group.title ?? "main"} className="mb-3">
          {group.title ? <p className="px-5 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-[var(--shell-muted)]">{group.title}</p> : null}
          <ul>
            {group.items.map((item) => (
              <Item key={item.href} item={item} onNavigate={onNavigate} />
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
