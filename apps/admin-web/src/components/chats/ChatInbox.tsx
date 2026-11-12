"use client";

import type { StaffSupportTicket, SupportTicketStatus } from "@lendwise/api-types";
import { Loader2, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { EmptyState } from "@/components/app/EmptyState";
import { ErrorState } from "@/components/app/ErrorState";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ApiFailure } from "@/lib/client-api";
import { canReadCustomers } from "@/lib/servicing";
import { ago, canAnswerSupport, CATEGORY_LABELS, INBOX_POLL_MS, listTickets, SUPPORT_STATUSES } from "@/lib/support";
import { cn } from "@/lib/utils";

import { useBorrowerNames } from "../BorrowerName";
import { PersonAvatar } from "../requests/parts";
import { useMe } from "../shell/MeContext";

/** The status tabs, in plain words. */
export const CHAT_TABS: Record<SupportTicketStatus, string> = { open: "Waiting for us", answered: "Answered", closed: "Closed" };

const EMPTY: Record<SupportTicketStatus, string> = {
  open: "No borrower is waiting for an answer. New questions from the app appear here.",
  answered: "No conversations are waiting on the borrower.",
  closed: "No conversations have been closed yet.",
};

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: StaffSupportTicket[]; next: string | null };

export const chatHref = (id: string) => `/chats/${encodeURIComponent(id)}`;

/** Who wrote the last message, as the list shows it. */
function lastLine(t: StaffSupportTicket): string {
  if (!t.last_message) return "No messages yet";
  const who = t.last_message.author === "staff" ? "Staff" : t.last_message.author === "system" ? "LendWise" : "Borrower";
  return `${who}: ${t.last_message.body}`;
}

/**
 * Chats inbox (ADR 0016): conversations with one status, most recent activity first, with the
 * borrower's name, the last message and an unread pill. The first page refreshes quietly every
 * `pollMs` while the browser tab is visible; later pages already loaded are kept.
 */
export function ChatInbox({ status, pollMs = INBOX_POLL_MS }: { status: SupportTicketStatus; pollMs?: number }) {
  const me = useMe();
  const router = useRouter();
  const readOnly = !canAnswerSupport(me.roles);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [now, setNow] = useState(() => new Date());
  const firstPage = useRef<Set<string>>(new Set());
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const fetchFirst = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoad({ kind: "loading" });
      const result = await listTickets(status);
      setNow(new Date());
      if (result.ok) {
        const current = loadRef.current;
        const fresh = result.data.items;
        // A quiet refresh swaps in the new first page and keeps any later pages already loaded.
        const freshIds = new Set(fresh.map((t) => t.id));
        const later = quiet && current.kind === "loaded" ? current.items.filter((t) => !freshIds.has(t.id) && !firstPage.current.has(t.id)) : [];
        firstPage.current = freshIds;
        setLoad({ kind: "loaded", items: [...fresh, ...later], next: later.length && current.kind === "loaded" ? current.next : result.data.next_cursor });
      } else if (!quiet) setLoad({ kind: "error", error: result });
    },
    [status],
  );

  useEffect(() => {
    void fetchFirst();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void fetchFirst(true);
    }, pollMs);
    return () => clearInterval(timer);
  }, [fetchFirst, pollMs]);

  async function loadMore() {
    if (load.kind !== "loaded" || !load.next) return;
    setMore({ busy: true, error: null });
    const result = await listTickets(status, load.next);
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items.filter((n) => !load.items.some((t) => t.id === n.id))], next: result.data.next_cursor });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  const items = load.kind === "loaded" ? load.items : [];
  const names = useBorrowerNames(
    items.map((t) => t.borrower_id),
    canReadCustomers(me.roles),
  );
  const unread = items.filter((t) => t.staff_unread_count > 0).length;
  const [tab, setTab] = useState(status);

  const body = (
    <>
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchFirst()} title="Couldn't load conversations" /> : null}
      {load.kind === "loading" ? (
        <Card className="gap-0 py-0" role="status">
          <span className="sr-only">Loading conversations…</span>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 border-b border-border px-4 py-4 last:border-b-0">
              <Skeleton className="size-10 rounded-full" />
              <div className="grid flex-1 gap-2">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          ))}
        </Card>
      ) : null}
      {load.kind === "loaded" && items.length === 0 ? <EmptyState icon={MessagesSquare} title={`${CHAT_TABS[status]}: nothing here`} description={EMPTY[status]} /> : null}

      {items.length > 0 ? (
        <Card className="gap-0 py-0">
          <ul aria-label={`${CHAT_TABS[status]} conversations`}>
            {items.map((t) => {
              const fresh = t.staff_unread_count > 0;
              const name = names[t.borrower_id];
              return (
                <li key={t.id} className="border-b border-border last:border-b-0">
                  <Link
                    href={chatHref(t.id)}
                    className="flex items-start gap-3 px-4 py-4 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring sm:gap-4"
                  >
                    <PersonAvatar name={name ?? CATEGORY_LABELS[t.category]} size="lg" className="mt-0.5" />
                    <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
                      <span className="flex items-baseline gap-2">
                        <span className={cn("min-w-0 flex-1 truncate text-foreground", fresh ? "font-semibold" : "font-medium")}>{t.subject}</span>
                        <time dateTime={t.updated_at} className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {ago(t.updated_at, now)}
                        </time>
                      </span>
                      <span className="truncate text-sm text-muted-foreground">{lastLine(t)}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{name ?? "Borrower"}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{t.reference}</span>
                        <StatusBadge tone="neutral" label={CATEGORY_LABELS[t.category] ?? t.category} />
                        {fresh ? (
                          <span className="inline-flex h-6 items-center rounded-full bg-primary px-2.5 font-semibold text-primary-foreground">
                            {t.staff_unread_count} new
                            <span className="sr-only"> unread message{t.staff_unread_count === 1 ? "" : "s"}</span>
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {load.kind === "loaded" && items.length > 0 ? (
        <div className="grid justify-items-start gap-3 sm:flex sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {items.length} conversation{items.length === 1 ? "" : "s"}
            {load.next ? " loaded, more available" : ""}
          </p>
          {more.error ? <ErrorState error={more.error} onRetry={() => void loadMore()} title="Couldn't load more" /> : null}
          {load.next ? (
            <Button variant="outline" className="bg-card" onClick={() => void loadMore()} disabled={more.busy}>
              {more.busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              Load more
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );

  return (
    <>
      <PageHeader
        title="Chats"
        description={readOnly ? "Borrower conversations, most recent first. Auditors can read them but not reply." : "Borrower conversations, most recent first. Answer the ones waiting for us."}
      />
      <div className="grid gap-4">
        <Tabs
          value={tab}
          onValueChange={(next) => {
            setTab(next as SupportTicketStatus);
            router.push(next === "open" ? "/chats" : `/chats?status=${next}`, { scroll: false });
          }}
          className="gap-4"
        >
          <TabsList aria-label="Conversation status" className="h-11 max-w-full justify-start overflow-x-auto rounded-full bg-card p-1 shadow-soft ring-1 ring-border group-data-horizontal/tabs:h-11">
            {SUPPORT_STATUSES.map((s) => (
              <TabsTrigger
                key={s}
                value={s}
                className="rounded-full px-4 data-active:bg-brand-deep data-active:text-brand-deep-foreground dark:data-active:bg-brand-deep dark:data-active:text-brand-deep-foreground"
              >
                {CHAT_TABS[s]}
                {s === status && unread > 0 ? (
                  <span className="rounded-full bg-primary px-1.5 text-xs font-semibold tabular-nums text-primary-foreground">
                    {unread}
                    <span className="sr-only"> with unread messages</span>
                  </span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
          {SUPPORT_STATUSES.map((s) => (
            <TabsContent key={s} value={s} className="grid gap-4">
              {s === status ? body : null}
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </>
  );
}

