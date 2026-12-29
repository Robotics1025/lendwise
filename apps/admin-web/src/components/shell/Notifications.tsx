"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Icon, type IconName } from "@/components/ui/Icon";
import { listApplications } from "@/lib/client-api";
import { readPrefs } from "@/lib/notification-prefs";
import { listLoans, listPayments } from "@/lib/servicing-api";
import { ago, listTickets } from "@/lib/support";
import { cn } from "@/lib/utils";

import { usePopover } from "./usePopover";

interface Item {
  id: string;
  icon: IconName;
  title: string;
  text: string;
  at: string;
  href: string;
}

const SEEN_KEY = "lw.notifications.seen";

async function loadItems(): Promise<Item[]> {
  const on = readPrefs();
  const none = Promise.resolve(null);
  const [apps, pays, failed, loans, tickets] = await Promise.all([
    on.applications ? listApplications({ status: "submitted", limit: 5 }) : none,
    on.payments ? listPayments({ kind: "repayment", status: "succeeded", limit: 5 }) : none,
    on.failed ? listPayments({ status: "failed", limit: 5 }) : none,
    on.overdue ? listLoans({ status: "active", limit: 50 }) : none,
    on.support ? listTickets("open", null, 5) : none,
  ]);
  const items: Item[] = [];
  if (apps?.ok)
    for (const a of apps.data.items)
      items.push({
        id: `a-${a.id}`,
        icon: "document-text",
        title: "New loan application",
        text: "A customer submitted a loan request.",
        at: a.submitted_at,
        href: `/applications?open=${encodeURIComponent(a.id)}`,
      });
  if (pays?.ok)
    for (const p of pays.data.items)
      items.push({ id: `p-${p.id}`, icon: "money-recive", title: "Payment received", text: "A repayment was successfully recorded.", at: p.created_at, href: "/loans/payments" });
  if (failed?.ok)
    for (const p of failed.data.items)
      items.push({
        id: `f-${p.id}`,
        icon: "warning-2",
        title: "Payment failed",
        text: p.kind === "payout" ? "A loan payout did not go through." : "A repayment did not go through.",
        at: p.updated_at,
        href: "/loans/payments",
      });
  if (loans?.ok && Array.isArray(loans.data))
    for (const l of loans.data.filter((l) => l.days_overdue > 0).slice(0, 5))
      items.push({
        id: `o-${l.id}`,
        icon: "money-time",
        title: "Loan overdue",
        text: `${l.days_overdue} ${l.days_overdue === 1 ? "day" : "days"} past due.`,
        at: l.next_due_date ?? l.accepted_at,
        href: "/loans/overdue",
      });
  if (tickets?.ok)
    for (const t of tickets.data.items.filter((t) => t.staff_unread_count > 0))
      items.push({ id: `t-${t.id}`, icon: "message", title: "New support message", text: t.subject, at: t.updated_at, href: `/support?ticket=${encodeURIComponent(t.id)}` });
  return items.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 5);
}

/** Figma "Navigation / Notifications popover". */
export function Notifications() {
  const { open, setOpen, ref } = usePopover();
  const [items, setItems] = useState<Item[] | null>(null);
  const [seen, setSeen] = useState<string>("");
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    setSeen(localStorage.getItem(SEEN_KEY) ?? "");
    void loadItems().then(setItems);
  }, []);
  useEffect(() => {
    if (open) {
      setNow(new Date());
      void loadItems().then(setItems);
    }
  }, [open]);

  const unread = (items ?? []).filter((i) => i.at > seen).length;
  const markAll = () => {
    const stamp = new Date().toISOString();
    localStorage.setItem(SEEN_KEY, stamp);
    setSeen(stamp);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        aria-expanded={open}
        className="flex size-[26px] items-center justify-center"
        onClick={() => setOpen(!open)}
      >
        {unread ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/icons/notification.svg" alt="" width={26} height={26} />
        ) : (
          <Icon name="notification" className="size-[26px] text-ink" />
        )}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-4 top-[76px] z-50 flex max-h-[calc(100dvh-6rem)] flex-col gap-2 overflow-y-auto rounded-2xl border border-[#e7e5ed] bg-surface p-4 shadow-[0_8px_24px_rgba(0,0,0,0.12)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-[47px] sm:w-[400px] sm:max-w-[calc(100vw-2rem)]"
        >
          <div className="flex items-center justify-between">
            <p className="text-[19px] font-semibold text-ink">Notifications</p>
            <button type="button" className="text-[11px] font-medium text-brand" onClick={markAll}>
              Mark all as read
            </button>
          </div>
          <div className="h-px bg-[#e7e5ed]" />
          {items === null ? <p className="py-3 text-xs text-ink-2">Loading…</p> : null}
          {items?.length === 0 ? <p className="py-3 text-xs text-ink-2">You&apos;re all caught up.</p> : null}
          {items?.map((i) => (
            <div key={i.id}>
              <Link href={i.href} onClick={() => setOpen(false)} className="flex items-start gap-2.5 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-lavender-100">
                  <Icon name={i.icon} className="size-5 text-ink" />
                </span>
                <span className="grid min-w-0 flex-1 gap-1">
                  <span className="text-[13px] font-semibold text-ink">{i.title}</span>
                  <span className="truncate text-[11px] text-ink-2">{i.text}</span>
                  <span className="text-[10px] text-ink-2">{ago(i.at, now)}</span>
                </span>
                <span aria-hidden="true" className={cn("mt-1 size-[7px] shrink-0 rounded-full", i.at > seen ? "bg-brand" : "bg-transparent")} />
              </Link>
              <div className="h-px bg-[#e7e5ed]" />
            </div>
          ))}
          <Link href="/settings/notifications" onClick={() => setOpen(false)} className="flex h-10 items-center justify-center rounded-lg bg-[#f5f4ff] text-xs font-medium text-brand">
            Notification preferences
          </Link>
        </div>
      ) : null}
    </div>
  );
}
