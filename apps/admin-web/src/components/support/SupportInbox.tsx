"use client";

import type { StaffSupportTicket, SupportTicketStatus } from "@lendwise/api-types";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { ago, canAnswerSupport, INBOX_POLL_MS, listTickets, STATUS_LABELS, SUPPORT_STATUSES } from "@/lib/support";

import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "../StateViews";
import { CATEGORY_ICONS, CategoryTag } from "./SupportParts";

const EMPTY: Record<SupportTicketStatus, string> = {
  open: "No borrower is waiting for an answer. New questions from the app appear here.",
  answered: "No conversations are waiting on the borrower.",
  closed: "No conversations have been closed yet.",
};

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: StaffSupportTicket[]; next: string | null };

/** Who wrote the last message, as the list shows it. */
function lastLine(t: StaffSupportTicket): string {
  if (!t.last_message) return "No messages yet";
  const who = t.last_message.author === "staff" ? "Staff" : t.last_message.author === "system" ? "LendWise" : "Borrower";
  return `${who}: ${t.last_message.body}`;
}

/**
 * Staff support inbox (ADR 0016): conversations with the given status, most recent activity first,
 * with unread badges. The first page refreshes quietly every `pollMs` while the tab is visible.
 */
export function SupportInbox({ status, pollMs = INBOX_POLL_MS }: { status: SupportTicketStatus; pollMs?: number }) {
  const me = useMe();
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

  const unread = load.kind === "loaded" ? load.items.filter((t) => t.staff_unread_count > 0).length : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Support"
        lead={readOnly ? "Borrower conversations, most recent activity first. Auditors can read them but not reply." : "Borrower conversations, most recent activity first."}
      />

      <LayoutGroup id="support-tabs">
        <nav aria-label="Conversation status">
          <ul className="inline-flex gap-1 rounded-full bg-surface p-1 ring-1 ring-line">
            {SUPPORT_STATUSES.map((s) => {
              const current = s === status;
              return (
                <li key={s}>
                  <Link
                    href={`/support?status=${s}`}
                    aria-current={current ? "page" : undefined}
                    className={`relative inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${current ? "text-brand-navy" : "text-text-muted hover:text-text"}`}
                  >
                    {current ? <motion.span layoutId="support-tab-pill" aria-hidden="true" className="absolute inset-0 rounded-full bg-brand-mint shadow-[var(--glow-mint)]" /> : null}
                    <span className="relative">{STATUS_LABELS[s]}</span>
                    {current && unread > 0 ? (
                      <span className="relative inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-navy px-1.5 text-xs font-bold text-white">
                        <span aria-hidden="true">{unread}</span>
                        <span className="sr-only">, {unread} with unread messages</span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </LayoutGroup>

      {load.kind === "loading" ? <LoadingState label="Loading conversations…" rows={5} /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchFirst()} title="Couldn't load conversations" /> : null}
      {load.kind === "loaded" && load.items.length === 0 ? (
        <EmptyState icon="message-circle" title={`${STATUS_LABELS[status]}: nothing here`}>
          {EMPTY[status]}
        </EmptyState>
      ) : null}

      {load.kind === "loaded" && load.items.length > 0 ? (
        <>
          <ul aria-label={`${STATUS_LABELS[status]} conversations`} className="space-y-2.5">
            <AnimatePresence initial={false}>
              {load.items.map((t, i) => {
                const fresh = t.staff_unread_count > 0;
                return (
                  <motion.li
                    key={t.id}
                    layout="position"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.03 } }}
                    exit={{ opacity: 0 }}
                  >
                    <Link
                      href={`/support/${encodeURIComponent(t.id)}`}
                      className={`lift group flex items-start gap-3 rounded-[14px] border bg-surface p-4 text-text sm:gap-4 ${fresh ? "border-brand-green-text/50" : "border-line"}`}
                    >
                      <span aria-hidden="true" className="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-mint-wash text-brand-green-text">
                        <Icon name={CATEGORY_ICONS[t.category] ?? "circle-help"} size={20} />
                        {fresh ? <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-brand-mint ring-2 ring-surface motion-safe:animate-pulse" /> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className={`min-w-0 flex-1 truncate ${fresh ? "font-bold" : "font-semibold"}`}>{t.subject}</span>
                          <time dateTime={t.updated_at} className="shrink-0 text-xs text-text-muted">
                            {ago(t.updated_at, now)}
                          </time>
                        </span>
                        <span className="mt-0.5 block truncate text-sm text-text-muted">{lastLine(t)}</span>
                        <span className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-text-muted">{t.reference}</span>
                          <CategoryTag category={t.category} />
                          {fresh ? (
                            <span className="inline-flex items-center rounded-full bg-brand-mint px-2 py-0.5 text-xs font-bold text-brand-navy">
                              {t.staff_unread_count} new
                              <span className="sr-only"> unread message{t.staff_unread_count === 1 ? "" : "s"}</span>
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <Icon name="chevron-right" size={18} className="mt-3 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-text-muted" aria-live="polite">
              {load.items.length} conversation{load.items.length === 1 ? "" : "s"}
              {load.next ? " loaded, more available" : ""}
            </p>
            {more.error ? <ErrorState error={more.error} onRetry={() => void loadMore()} title="Couldn't load more" /> : null}
            {load.next ? (
              <button type="button" className="btn-primary btn-sm" onClick={() => void loadMore()} disabled={more.busy}>
                {more.busy ? "Loading…" : "Load more"}
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
