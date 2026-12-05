"use client";

import { Icon as FigmaIcon } from "@/components/lw/Icon";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { can } from "@/lib/roles";
import { canReadSupport } from "@/lib/support";

import { useMe } from "./MeContext";
import { badgeText, useNavCounts } from "./NavCounts";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Bell with a count of work waiting for this person: ID checks, requests waiting too long, unread chats. */
export function Notifications() {
  const me = useMe();
  const counts = useNavCounts();
  const ids = counts.pendingIdentities?.count ?? 0;
  const late = counts.slaBreaches ?? 0;
  const chats = counts.supportUnread ?? 0;
  const items = [
    can(me.roles, "identityReviews") && ids > 0
      ? {
          href: "/requests?tab=id-checks&status=pending",
          icon: "verify" as const,
          count: ids,
          text: `${badgeText(ids, counts.pendingIdentities?.more)} ${plural(ids, "ID check", "ID checks")} to review`,
        }
      : null,
    can(me.roles, "applications") && late > 0
      ? { href: "/requests?view=open", icon: "clock" as const, count: late, text: `${late} ${plural(late, "application has", "applications have")} been waiting too long` }
      : null,
    canReadSupport(me.roles) && chats > 0 ? { href: "/chats?status=open", icon: "message" as const, count: chats, text: `${chats} ${plural(chats, "chat has", "chats have")} unread messages` } : null,
  ].filter((i) => i !== null);
  const total = items.reduce((sum, i) => sum + i.count, 0);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative size-10 rounded-full" aria-label={total > 0 ? `Notifications, ${total} need attention` : "Notifications"}>
          <FigmaIcon name="notification" className="size-[26px] text-foreground" />
          {total > 0 ? (
            <span aria-hidden="true" className="absolute right-1.5 top-1.5 flex size-2.5">
              <span className="lw-ping absolute inline-flex size-full rounded-full bg-[#ff4d6d]" />
              <span className="relative inline-flex size-2.5 rounded-full bg-[#ff4d6d] ring-2 ring-card" />
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
        <DropdownMenuLabel>Needs your attention</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">Nothing is waiting for you.</p>
        ) : (
          items.map(({ href, icon: Icon, text }) => (
            <DropdownMenuItem key={href} asChild className="py-2.5">
              <Link href={href}>
                <FigmaIcon name={Icon} className="size-5 text-muted-foreground" />
                {text}
              </Link>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
