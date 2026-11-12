"use client";

import type { StaffSupportTicketDetail, SupportMessage, SupportTicketStatus } from "@lendwise/api-types";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatIsoDate } from "@/lib/format";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import {
  canAnswerSupport,
  changeStatus,
  dayKey,
  getTicket,
  MAX_MESSAGE,
  mergeMessages,
  postReply,
  STATUS_LABELS,
  SUPPORT_STATUSES,
  THREAD_POLL_MS,
  timeOf,
} from "@/lib/support";

import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";
import { ErrorState, LoadingState } from "../StateViews";
import { SendButton } from "./SendButton";
import { CategoryTag, TicketStatusChip } from "./SupportParts";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; ticket: StaffSupportTicketDetail };

const CLOSED_MESSAGE = "This conversation is closed, so the reply was not sent. Reopen it to reply.";

function Bubble({ m }: { m: SupportMessage }) {
  if (m.author === "system") {
    return (
      <div className="flex justify-center px-2">
        <p className="max-w-md rounded-full bg-surface-raised px-4 py-1.5 text-center text-xs text-text-muted ring-1 ring-line">
          <span className="sr-only">LendWise, automatic message: </span>
          {m.body}
          <span className="ml-2 tabular-nums">{timeOf(m.created_at)}</span>
        </p>
      </div>
    );
  }
  const staff = m.author === "staff";
  const who = staff ? (m.author_name ?? "LendWise support") : "Borrower";
  return (
    <div className={`flex items-end gap-2 ${staff ? "flex-row-reverse" : ""}`}>
      <span
        aria-hidden="true"
        className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${staff ? "bg-brand-navy text-white dark:bg-brand-mint dark:text-brand-navy" : "bg-mint-wash text-brand-green-text"}`}
      >
        <Icon name={staff ? "life-buoy" : "user"} size={16} />
      </span>
      <div className={`flex max-w-[min(34rem,80%)] flex-col ${staff ? "items-end" : "items-start"}`}>
        <span className="mb-1 px-1 text-xs font-semibold text-text-muted">{who}</span>
        <div
          className={`whitespace-pre-wrap break-words px-4 py-2.5 text-[0.95rem] leading-relaxed shadow-[var(--card-glow)] ${
            staff ? "rounded-[18px] rounded-br-[6px] bg-[var(--chat-staff)] text-[var(--chat-staff-text)]" : "rounded-[18px] rounded-bl-[6px] bg-[var(--chat-borrower)] text-[var(--chat-borrower-text)] ring-1 ring-line"
          }`}
        >
          {m.body}
        </div>
        <time dateTime={m.created_at} className="mt-1 px-1 text-xs tabular-nums text-text-muted">
          {timeOf(m.created_at)}
        </time>
      </div>
    </div>
  );
}

/**
 * One support conversation (ADR 0016) as a chat: the borrower on the left, staff on the right,
 * system notes centred. It polls for new messages every `pollMs` while the conversation is not
 * closed and the tab is visible. Responders can reply and change the status; auditors only read.
 */
export function SupportThread({ ticketId, pollMs = THREAD_POLL_MS }: { ticketId: string; pollMs?: number }) {
  const me = useMe();
  const canAnswer = canAnswerSupport(me.roles);
  const replyId = useId();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState<SupportTicketStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const attempt = useRef<Attempt<{ ticketId: string; body: string }> | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const firstPaint = useRef(true);

  const fetchTicket = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoad({ kind: "loading" });
      const result = await getTicket(ticketId);
      if (result.ok) {
        setLoad((current) =>
          current.kind === "loaded" ? { kind: "loaded", ticket: { ...result.data, messages: mergeMessages(current.ticket.messages, result.data.messages) } } : { kind: "loaded", ticket: result.data },
        );
      } else if (!quiet) setLoad({ kind: "error", error: result });
    },
    [ticketId],
  );

  useEffect(() => {
    void fetchTicket();
  }, [fetchTicket]);

  const closed = load.kind === "loaded" && load.ticket.status === "closed";
  useEffect(() => {
    if (load.kind !== "loaded" || closed) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void fetchTicket(true);
    }, pollMs);
    return () => clearInterval(timer);
  }, [load.kind, closed, fetchTicket, pollMs]);

  // Keep the newest message in view unless the reader has scrolled up to read history.
  const count = load.kind === "loaded" ? load.ticket.messages.length : 0;
  useLayoutEffect(() => {
    const el = logRef.current;
    if (!el || !count) return;
    if (stickToBottom.current) el.scrollTop = el.scrollHeight;
    firstPaint.current = false;
  }, [count]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (load.kind !== "loaded" || sending) return;
    const body = draft.trim();
    if (!body) {
      setSendError("Write a message first.");
      return;
    }
    if (body.length > MAX_MESSAGE) {
      setSendError(`Keep the reply to ${MAX_MESSAGE} characters.`);
      return;
    }
    const current = resolveAttempt(attempt.current, { ticketId, body }, () => newIdempotencyKey("support"));
    attempt.current = current;
    setSending(true);
    setSendError(null);
    const result = await postReply(ticketId, body, current.idempotencyKey);
    setSending(false);
    if (result.ok) {
      attempt.current = null;
      setDraft("");
      stickToBottom.current = true;
      setLoad((l) => (l.kind === "loaded" ? { kind: "loaded", ticket: { ...l.ticket, status: "answered", messages: mergeMessages(l.ticket.messages, [result.data]) } } : l));
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    if (result.code === "support_ticket_closed") {
      setSendError(CLOSED_MESSAGE);
      void fetchTicket(true);
    } else setSendError(result.detail && result.status < 500 ? `${result.message} (${result.detail})` : result.message);
  }

  async function setStatus(next: SupportTicketStatus) {
    if (load.kind !== "loaded" || load.ticket.status === next || statusBusy) return;
    setStatusBusy(next);
    setStatusError(null);
    const result = await changeStatus(ticketId, next, newIdempotencyKey("support-status"));
    setStatusBusy(null);
    if (result.ok) {
      setLoad((l) => (l.kind === "loaded" ? { kind: "loaded", ticket: { ...l.ticket, ...result.data, messages: l.ticket.messages } } : l));
      setSendError(null);
      void fetchTicket(true);
    } else setStatusError(result.message);
  }

  if (load.kind === "loading") return <LoadingState label="Loading conversation…" rows={6} />;
  if (load.kind === "error") {
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState error={load.error} onRetry={() => void fetchTicket()} title={load.error.status === 404 ? "We couldn't find that conversation" : "Couldn't load this conversation"} />
      </div>
    );
  }

  const t = load.ticket;
  const remaining = MAX_MESSAGE - draft.trim().length;

  return (
    <div className="space-y-4">
      <BackLink />
      <header className="rounded-[16px] border border-line bg-surface p-4 shadow-[var(--card-glow)] sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <TicketStatusChip status={t.status} />
              <CategoryTag category={t.category} />
              <span className="font-mono text-xs text-text-muted">{t.reference}</span>
            </div>
            <h1 className="page-title break-words">{t.subject}</h1>
            <p className="mt-1 text-sm text-text-muted">
              Started {formatDateTime(t.created_at)} by borrower{" "}
              <Link href={`/customers/${encodeURIComponent(t.borrower_id)}`} className="link font-mono">
                {t.borrower_id}
              </Link>
            </p>
          </div>
          {canAnswer ? (
            <div className="shrink-0">
              <p id={`${replyId}-status`} className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
                Status
              </p>
              <div role="group" aria-labelledby={`${replyId}-status`} className="inline-flex gap-1 rounded-full bg-surface-raised p-1 ring-1 ring-line">
                {SUPPORT_STATUSES.map((s) => {
                  const current = t.status === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={current}
                      disabled={statusBusy !== null}
                      onClick={() => void setStatus(s)}
                      className={`relative inline-flex min-h-10 items-center rounded-full px-3.5 text-sm font-semibold transition-colors disabled:cursor-wait ${current ? "text-white dark:text-brand-navy" : "text-text-muted hover:text-text"}`}
                    >
                      {current ? <motion.span layoutId={`${replyId}-status-pill`} aria-hidden="true" className="absolute inset-0 rounded-full bg-brand-navy dark:bg-brand-mint" /> : null}
                      <span className="relative">{statusBusy === s ? "Saving…" : STATUS_LABELS[s]}</span>
                    </button>
                  );
                })}
              </div>
              {statusError ? (
                <p role="alert" className="field-error">
                  <Icon name="circle-alert" size={16} />
                  {statusError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <section aria-label="Conversation" className="overflow-hidden rounded-[16px] border border-line bg-surface shadow-[var(--card-glow)]">
        <div
          ref={logRef}
          role="log"
          aria-label={`Messages in ${t.reference}`}
          tabIndex={0}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="max-h-[min(60dvh,38rem)] min-h-64 space-y-4 overflow-y-auto bg-[radial-gradient(circle_at_1px_1px,var(--line)_1px,transparent_0)] bg-[length:22px_22px] px-3 py-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-green-text sm:px-6"
        >
          {t.messages.length === 0 ? <p className="py-10 text-center text-sm text-text-muted">No messages in this conversation yet.</p> : null}
          <AnimatePresence initial={false}>
            {t.messages.map((m, i) => {
              const day = dayKey(m.created_at);
              const newDay = i === 0 || dayKey(t.messages[i - 1].created_at) !== day;
              return (
                <Fragment key={m.id}>
                  {newDay ? (
                    <div className="flex items-center gap-3 py-1 text-xs font-semibold text-text-muted">
                      <span aria-hidden="true" className="h-px flex-1 bg-line" />
                      <span>{formatIsoDate(day)}</span>
                      <span aria-hidden="true" className="h-px flex-1 bg-line" />
                    </div>
                  ) : null}
                  <motion.div initial={firstPaint.current ? false : { opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}>
                    <Bubble m={m} />
                  </motion.div>
                </Fragment>
              );
            })}
          </AnimatePresence>
        </div>

        <div className="border-t border-line bg-surface p-3 sm:p-4">
          {!canAnswer ? (
            <p className="notice-info flex items-center gap-2">
              <Icon name="eye" size={18} className="shrink-0" />
              Read-only: auditors can read conversations but cannot reply or change their status.
            </p>
          ) : t.status === "closed" ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2 text-sm text-text-muted">
                <Icon name="archive" size={18} className="shrink-0" />
                This conversation is closed. Reopen it to reply.
              </p>
              <button type="button" className="btn-secondary btn-sm" disabled={statusBusy !== null} onClick={() => void setStatus("open")}>
                <Icon name="rotate-ccw" size={16} />
                {statusBusy === "open" ? "Reopening…" : "Reopen conversation"}
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void send(e)} className="space-y-2" noValidate>
              <label htmlFor={replyId} className="sr-only">
                Reply to the borrower
              </label>
              <div className="flex items-end gap-2 rounded-[20px] border border-line bg-surface-raised p-1.5 pl-4 transition-[border-color,box-shadow] focus-within:border-brand-green-text focus-within:shadow-[0_0_0_4px_var(--mint-wash)]">
                <textarea
                  id={replyId}
                  value={draft}
                  rows={2}
                  maxLength={MAX_MESSAGE + 200}
                  placeholder="Write a reply… (Ctrl+Enter to send)"
                  aria-describedby={`${replyId}-hint${sendError ? ` ${replyId}-error` : ""}`}
                  aria-invalid={sendError && sendError !== CLOSED_MESSAGE ? true : undefined}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (sendError) setSendError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  className="max-h-48 min-h-11 flex-1 resize-y bg-transparent py-2 text-[0.95rem] text-text outline-none placeholder:text-text-muted focus-visible:outline-none"
                />
                <SendButton busy={sending} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <p id={`${replyId}-hint`} className={`text-xs tabular-nums ${remaining < 0 ? "font-semibold text-danger" : "text-text-muted"}`}>
                  {remaining < 0 ? `${-remaining} characters over the limit` : `${remaining} characters left`} · The borrower is notified in the app.
                </p>
                {sendError ? (
                  <p id={`${replyId}-error`} role="alert" className="field-error mt-0">
                    <Icon name="circle-alert" size={16} />
                    {sendError}
                  </p>
                ) : null}
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/support" className="inline-flex min-h-11 items-center gap-1.5 rounded-full text-sm font-semibold text-text-muted hover:text-text">
      <Icon name="arrow-left" size={18} />
      All conversations
    </Link>
  );
}
