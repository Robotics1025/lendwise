"use client";

import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { isActive, isChildActive, navFor, type NavItem } from "@/lib/nav";

import { Icon } from "../Icon";
import { useMe } from "./MeContext";
import { badgeText, useNavCounts } from "./NavCounts";

const ROW = "group relative flex min-h-11 w-full items-center gap-3 rounded-[10px] text-[0.94rem] font-medium transition-colors duration-150";
const IDLE = "text-[var(--shell-muted)] hover:bg-white/[0.07] hover:text-white";
const ACTIVE = "font-semibold text-shell-active-text";

/**
 * The mint pill behind the current page. Every row draws it with the same `layoutId`, so when
 * the page changes Motion slides it from the old row to the new one (no slide with reduced motion).
 */
function ActivePill() {
  return <motion.span layoutId="nav-active-pill" aria-hidden="true" className="absolute inset-0 rounded-[10px] bg-shell-active shadow-[var(--glow-mint)]" />;
}

/** Count badge (a pulsing dot on the icon rail); the count is in the link's accessible name too. */
function Badge({ text, label, collapsed }: { text: string; label: string; collapsed: boolean }) {
  if (collapsed) {
    return (
      <span className="absolute right-2 top-1.5 flex size-2.5">
        <span aria-hidden="true" className="absolute inline-flex size-full rounded-full bg-badge opacity-60 motion-safe:animate-ping" />
        <span aria-hidden="true" className="relative inline-flex size-2.5 rounded-full bg-badge ring-2 ring-[var(--shell)]" />
        <span className="sr-only">{label}</span>
      </span>
    );
  }
  return (
    <span className="relative ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-badge px-1.5 text-xs font-bold text-badge-text">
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
  if (item.badge === "support" && counts.supportUnread) {
    return { text: badgeText(counts.supportUnread), label: `, ${counts.supportUnread} unread` };
  }
  return null;
}

function Item({ item, onNavigate, collapsed }: { item: NavItem; onNavigate?: () => void; collapsed: boolean }) {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams() ?? new URLSearchParams();
  const id = useId();
  const badge = useBadge(item);
  const within = isActive(item, pathname);
  const [open, setOpen] = useState(within);
  useEffect(() => {
    if (within) setOpen(true);
  }, [within]);

  const pad = collapsed ? "justify-center px-0" : "px-3";
  const label = <span className={collapsed ? "sr-only" : "relative flex-1 text-left"}>{item.label}</span>;

  // The icon rail has no submenus: every item is one icon link (the page has its own filters).
  if (!item.children?.length || collapsed) {
    const soon = item.phase !== "mvp";
    return (
      <li>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={within ? "page" : undefined}
          title={collapsed ? item.label : undefined}
          className={`${ROW} ${pad} ${within ? ACTIVE : IDLE}`}
        >
          {within ? <ActivePill /> : null}
          <Icon name={item.icon} size={20} className="relative shrink-0" />
          {label}
          {soon && !collapsed ? <span className="relative rounded-full border border-current px-1.5 text-[0.7rem] font-semibold">Soon</span> : null}
          {badge ? <Badge {...badge} collapsed={collapsed} /> : null}
        </Link>
      </li>
    );
  }

  const childActive = item.children.some((c) => isChildActive(c, pathname, search));
  // On a detail page (e.g. /applications/app-1) no child matches: the parent carries the pill.
  const parentActive = within && (!childActive || !open);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? `${id}-sub` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`${ROW} ${pad} ${parentActive ? ACTIVE : IDLE}`}
      >
        {parentActive ? <ActivePill /> : null}
        <Icon name={item.icon} size={20} className="relative shrink-0" />
        {label}
        {badge ? <Badge {...badge} collapsed={false} /> : null}
        <Icon name="chevron-down" size={18} className={`relative shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.ul
            key="sub"
            id={`${id}-sub`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative ml-[1.35rem] overflow-hidden border-l border-white/10 pl-2"
          >
            {item.children.map((child) => {
              const active = isChildActive(child, pathname, search);
              return (
                <li key={child.href} className="py-0.5 first:pt-1 last:pb-1">
                  <Link
                    href={child.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex min-h-10 items-center rounded-[10px] px-3 text-sm transition-colors ${active ? ACTIVE : IDLE}`}
                  >
                    {active ? <ActivePill /> : null}
                    <span className="relative">{child.label}</span>
                  </Link>
                </li>
              );
            })}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </li>
  );
}

/**
 * Grouped, role-aware navigation. The fixed sidebar (which can collapse to an icon rail) and the
 * phone drawer share it; each copy has its own LayoutGroup so their pills never fly between them.
 */
export function NavList({ onNavigate, testId, collapsed = false }: { onNavigate?: () => void; testId?: string; collapsed?: boolean }) {
  const me = useMe();
  const groupId = useId();
  return (
    <LayoutGroup id={testId ?? groupId}>
      <nav aria-label="Main" data-testid={testId} className="px-3 py-2">
        {navFor(me.roles).map((group, gi) => (
          <div key={group.title ?? "main"} className="mb-2">
            {group.title && !collapsed ? (
              <p className="px-3 pb-1.5 pt-4 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-[var(--shell-muted)]">{group.title}</p>
            ) : null}
            {group.title && collapsed && gi > 0 ? <div aria-hidden="true" className="mx-2 my-3 h-px bg-white/10" /> : null}
            <ul className="space-y-1">
              {group.items.map((item) => (
                <Item key={item.href} item={item} onNavigate={onNavigate} collapsed={collapsed} />
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </LayoutGroup>
  );
}
