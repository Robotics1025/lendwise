"use client";

import Link from "next/link";

import { can } from "@/lib/roles";
import { canReadSupport } from "@/lib/support";

import { Icon } from "../Icon";
import { useMe } from "./MeContext";
import { badgeText, useNavCounts } from "./NavCounts";

/** Bell with a count of work that needs attention (pending ID checks + applications past SLA). */
export function Notifications() {
  const me = useMe();
  const counts = useNavCounts();
  const ids = counts.pendingIdentities?.count ?? 0;
  const late = counts.slaBreaches ?? 0;
  const support = counts.supportUnread ?? 0;
  const total = ids + late + support;
  const items = [
    can(me.roles, "identityReviews") && ids > 0
      ? { href: "/id-checks?status=pending", text: `${badgeText(ids, counts.pendingIdentities?.more)} ID check${ids === 1 ? "" : "s"} waiting for review`, icon: "id-card" as const }
      : null,
    can(me.roles, "applications") && late > 0 ? { href: "/applications?view=open", text: `${late} application${late === 1 ? "" : "s"} past the SLA`, icon: "triangle-alert" as const } : null,
    canReadSupport(me.roles) && support > 0
      ? { href: "/support?status=open", text: `${support} support conversation${support === 1 ? "" : "s"} with unread messages`, icon: "message-circle" as const }
      : null,
  ].filter((i) => i !== null);

  return (
    <details className="relative">
      <summary className="relative flex size-11 cursor-pointer list-none items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-raised hover:text-text [&::-webkit-details-marker]:hidden">
        <Icon name="bell" size={22} />
        <span className="sr-only">Notifications{total > 0 ? `, ${total} need attention` : ""}</span>
        {total > 0 ? (
          <span aria-hidden="true" className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[0.65rem] font-bold text-white ring-2 ring-surface dark:text-brand-navy">
            {total > 9 ? "9+" : total}
          </span>
        ) : null}
      </summary>
      <div className="menu-pop absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-[14px] border border-line bg-surface p-2 text-text shadow-3">
        <p className="px-2 py-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">Needs attention</p>
        {items.length === 0 ? (
          <p className="px-2 py-3 text-sm text-text-muted">You&apos;re all caught up.</p>
        ) : (
          <ul>
            {items.map((i) => (
              <li key={i.href}>
                <Link href={i.href} className="flex min-h-11 items-center gap-3 rounded-[6px] px-2 py-2 text-sm hover:bg-surface-raised">
                  <Icon name={i.icon} size={18} className="shrink-0 text-tone-pending-icon" />
                  {i.text}
                  <Icon name="chevron-right" size={16} className="ml-auto shrink-0 text-text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
