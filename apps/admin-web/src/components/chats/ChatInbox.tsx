"use client";

import type { StaffSupportTicket, SupportTicketStatus } from "@lendwise/api-types";
import { Check, CheckCheck, ChevronDown, Loader2, MessagesSquare, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useDeferredValue, useEffect, useRef, useState } from "react";

import { ErrorState } from "@/components/app/ErrorState";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ApiFailure } from "@/lib/client-api";
import { ago, CATEGORY_LABELS, INBOX_POLL_MS, listTickets } from "@/lib/support";
import { cn } from "@/lib/utils";

import { useBorrowerNames } from "../BorrowerName";
import { PersonAvatar } from "../requests/parts";

/** The inbox tabs: every conversation, then one per status. */
export type ChatTab = "all" | SupportTicketStatus;
export const CHAT_TABS: Record<ChatTab, string> = { all: "All", open: "Open", answered: "Answered", closed: "Closed" };
export const TAB_ORDER: readonly ChatTab[] = ["all", "open", "answered", "closed"];

/** Plain words for a status (the thread header, status changes). */
export const STATUS_WORDS: Record<SupportTicketStatus, string> = { open: "Waiting for us", answered: "Answered", closed: "Closed" };

type Sort = "newest" | "oldest" | "unread";
const SORTS: Record<Sort, string> = { newest: "Newest", oldest: "Oldest", unread: "Unread first" };

const EMPTY: Record<ChatTab, string> = {
  all: "No borrower has started a conversation yet. Questions from the app appear here.",
  open: "No borrower is waiting for an answer. New questions from the app appear here.",
  answered: "No conversations are waiting on the borrower.",
  closed: "No conversations have been closed yet.",
};

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: StaffSupportTicket[]; next: string | null };

export const chatHref = (id: string) => `/chats/${encodeURIComponent(id)}`;

/** The last message as the row previews it: "You:" for staff, nothing before the borrower's. */
function preview(t: StaffSupportTicket): string {
  if (!t.last_message) return "No messages yet";
  const who = t.last_message.author === "staff" ? "You: " : t.last_message.author === "system" ? "LendWise: " : "";
  return `${who}${t.last_message.body}`;
}

function sortBy(items: StaffSupportTicket[], sort: Sort, unreadOf: (t: StaffSupportTicket) => number): StaffSupportTicket[] {
  if (sort === "oldest") return items.toSorted((a, b) => a.updated_at.localeCompare(b.updated_at));
  if (sort === "unread") return items.toSorted((a, b) => Number(unreadOf(b) > 0) - Number(unreadOf(a) > 0) || b.updated_at.localeCompare(a.updated_at));
  return items;
}

export interface ChatInboxProps {
  tab: ChatTab;
  onTabChange: (tab: ChatTab) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Whether this person may read customers (to show borrower names). */
  readsCustomers: boolean;
  /** Conversations this person has opened, with the activity time they saw: shown as read. */
  seen: Record<string, string>;
  /** Bumped by the thread after a reply or a status change: the list refreshes quietly. */
  refreshKey?: number;
  pollMs?: number;
  className?: string;
}

/**
 * The help desk's inbox column (ADR 0016): sort menu, search over the loaded conversations, text
 * tabs per status and one row per conversation (avatar, name, last message, relative time, unread
 * count or read ticks). The first page refreshes quietly every `pollMs` while the browser tab is
 * visible; later pages already loaded are kept.
 */
export function ChatInbox({ tab, onTabChange, selectedId, onSelect, readsCustomers, seen, refreshKey = 0, pollMs = INBOX_POLL_MS, className }: ChatInboxProps) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [now, setNow] = useState(() => new Date());
  const [sort, setSort] = useState<Sort>("newest");
  const [query, setQuery] = useState("");
  const search = useDeferredValue(query.trim().toLowerCase());
  const firstPage = useRef<Set<string>>(new Set());
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const status = tab === "all" ? null : tab;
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

  const lastRefresh = useRef(refreshKey);
  useEffect(() => {
    if (refreshKey === lastRefresh.current) return;
    lastRefresh.current = refreshKey;
    void fetchFirst(true);
  }, [refreshKey, fetchFirst]);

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
    readsCustomers,
  );
  const unreadOf = (t: StaffSupportTicket) => (seen[t.id] !== undefined && seen[t.id]! >= t.updated_at ? 0 : t.staff_unread_count);
  const titleOf = (t: StaffSupportTicket) => names[t.borrower_id] ?? t.subject;
  const visible = sortBy(
    search ? items.filter((t) => `${titleOf(t)} ${t.subject} ${t.reference} ${t.last_message?.body ?? ""}`.toLowerCase().includes(search)) : items,
    sort,
    unreadOf,
  );
  const unread = items.filter((t) => unreadOf(t) > 0).length;

  const list = (
    <>
      {load.kind === "error" ? (
        <div className="p-4">
          <ErrorState error={load.error} onRetry={() => void fetchFirst()} title="Couldn't load conversations" />
        </div>
      ) : null}
      {load.kind === "loading" ? (
        <div role="status">
          <span className="sr-only">Loading conversations…</span>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5">
              <Skeleton className="size-10 rounded-full" />
              <div className="grid flex-1 gap-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-4/5" />
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {load.kind === "loaded" && visible.length === 0 ? (
        <div className="grid justify-items-center gap-2 px-6 py-12 text-center">
          <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <MessagesSquare className="size-5" />
          </span>
          <p className="font-medium text-foreground">{search ? "No conversation matches" : "Nothing here"}</p>
          <p className="text-sm text-muted-foreground">{search ? "Try a name, a reference or a word from the message." : EMPTY[tab]}</p>
        </div>
      ) : null}
      {visible.length > 0 ? (
        <ul aria-label={`${CHAT_TABS[tab]} conversations`} className="divide-y divide-border">
          {visible.map((t) => {
            const count = unreadOf(t);
            const fresh = count > 0;
            const selected = t.id === selectedId;
            const fromStaff = t.last_message?.author === "staff";
            return (
              <li key={t.id}>
                <Link
                  href={chatHref(t.id)}
                  aria-current={selected ? "true" : undefined}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    onSelect(t.id);
                  }}
                  className={cn(
                    "relative flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring",
                    selected && "bg-muted before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-primary hover:bg-muted",
                  )}
                >
                  <PersonAvatar name={names[t.borrower_id] ?? null} size="lg" accountId={readsCustomers ? t.borrower_id : undefined} />
                  <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
                    <span className="flex items-baseline gap-2">
                      <span className={cn("min-w-0 flex-1 truncate text-sm text-foreground", fresh ? "font-semibold" : "font-medium")}>{titleOf(t)}</span>
                      <time dateTime={t.updated_at} className={cn("shrink-0 text-xs tabular-nums", fresh ? "font-semibold text-foreground" : "text-muted-foreground")}>
                        {ago(t.updated_at, now)}
                      </time>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={cn("min-w-0 flex-1 truncate text-[13px]", fresh ? "font-semibold text-foreground" : "text-muted-foreground")}>{preview(t)}</span>
                      {fresh ? (
                        <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold tabular-nums text-primary-foreground">
                          {count}
                          <span className="sr-only"> unread message{count === 1 ? "" : "s"}</span>
                        </span>
                      ) : fromStaff ? (
                        t.unread_count > 0 ? (
                          <Check role="img" aria-label="Sent, not read yet" className="size-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <CheckCheck role="img" aria-label="Read by the borrower" className="size-4 shrink-0 text-brand-deep dark:text-primary" />
                        )
                      ) : null}
                    </span>
                    <span className="sr-only">
                      {`${t.subject}, ${t.reference}, ${CATEGORY_LABELS[t.category] ?? t.category}, ${STATUS_WORDS[t.status]}`}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
      {load.kind === "loaded" && load.next ? (
        <div className="grid gap-2 p-4">
          {more.error ? <ErrorState error={more.error} onRetry={() => void loadMore()} title="Couldn't load more" /> : null}
          <Button variant="outline" size="sm" className="bg-card" onClick={() => void loadMore()} disabled={more.busy}>
            {more.busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            Load more
          </Button>
        </div>
      ) : null}
    </>
  );

  return (
    <section aria-labelledby="inbox-heading" className={cn("flex min-h-0 flex-col bg-card", className)}>
      <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3">
        <h1 id="inbox-heading" className="text-lg font-semibold tracking-tight text-foreground">
          <span className="sr-only">Chats:</span> Inbox
        </h1>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-1 px-2 text-muted-foreground hover:text-foreground" aria-label={`Sort conversations: ${SORTS[sort]}`}>
              {SORTS[sort]}
              <ChevronDown aria-hidden="true" className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as Sort)}>
              {(Object.keys(SORTS) as Sort[]).map((s) => (
                <DropdownMenuRadioItem key={s} value={s}>
                  {SORTS[s]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="px-4 pb-2">
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            aria-label="Search conversations"
            className="h-10 border-transparent bg-muted pl-9 shadow-none dark:bg-muted"
          />
        </div>
      </div>
      <Tabs value={tab} onValueChange={(next) => onTabChange(next as ChatTab)} className="min-h-0 flex-1 gap-0">
        <TabsList variant="line" aria-label="Conversation status" className="h-auto w-full justify-start gap-5 rounded-none border-b border-border px-4 pt-1 pb-0 group-data-horizontal/tabs:h-auto">
          {TAB_ORDER.map((s) => (
            <TabsTrigger
              key={s}
              value={s}
              className="h-auto flex-none rounded-none px-0 pt-1 pb-2.5 text-[13px] group-data-horizontal/tabs:after:bottom-[-1px] data-active:font-semibold data-active:text-foreground after:bg-primary"
            >
              {CHAT_TABS[s]}
              {s === tab && unread > 0 ? (
                <span className="rounded-full bg-primary px-1.5 text-[11px] font-bold tabular-nums text-primary-foreground">
                  {unread}
                  <span className="sr-only"> with unread messages</span>
                </span>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
        {TAB_ORDER.map((s) => (
          <TabsContent key={s} value={s} className="min-h-0 flex-1 overflow-y-auto">
            {s === tab ? list : null}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
