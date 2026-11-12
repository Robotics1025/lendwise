"use client";

import type { Customer, StaffSupportTicketDetail, SupportMessage, SupportTicketStatus } from "@lendwise/api-types";
import { Archive, Eye, Loader2, RotateCcw, Send } from "lucide-react";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { DetailCard, DetailLayout, DetailList } from "@/components/app/DetailLayout";
import { ErrorState } from "@/components/app/ErrorState";
import { notify } from "@/components/app/notify";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatDay, formatIsoDate } from "@/lib/format";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { canReadCustomers } from "@/lib/servicing";
import { getCustomer } from "@/lib/servicing-api";
import { canAnswerSupport, CATEGORY_LABELS, changeStatus, dayKey, getTicket, MAX_MESSAGE, mergeMessages, postReply, SUPPORT_STATUSES, THREAD_POLL_MS, timeOf } from "@/lib/support";
import { cn } from "@/lib/utils";

import { DetailSkeleton } from "../requests/ApplicationDetail";
import { PersonAvatar } from "../requests/parts";
import { useMe } from "../shell/MeContext";
import { CHAT_TABS } from "./ChatInbox";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; ticket: StaffSupportTicketDetail };

const CLOSED_MESSAGE = "This conversation is closed, so the reply was not sent. Reopen it to reply.";

const STATUS_DONE: Record<SupportTicketStatus, string> = { open: "Conversation reopened", answered: "Marked as answered", closed: "Conversation closed" };

function Bubble({ m, borrower }: { m: SupportMessage; borrower: string }) {
  if (m.author === "system") {
    return (
      <div className="flex justify-center px-2">
        <p className="max-w-md rounded-full bg-muted px-4 py-1.5 text-center text-xs text-muted-foreground">
          <span className="sr-only">LendWise, automatic message: </span>
          {m.body}
          <span className="ml-2 tabular-nums">{timeOf(m.created_at)}</span>
        </p>
      </div>
    );
  }
  const staff = m.author === "staff";
  const who = staff ? (m.author_name ?? "LendWise support") : borrower;
  return (
    <div className={cn("flex items-end gap-2", staff && "flex-row-reverse")}>
      <PersonAvatar name={who} size="sm" className="mb-5" />
      <div className={cn("flex max-w-[min(34rem,82%)] flex-col", staff ? "items-end" : "items-start")}>
        <span className="mb-1 px-1 text-xs font-medium text-muted-foreground">{who}</span>
        <div
          className={cn(
            "whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
            staff ? "rounded-br-md bg-brand-deep text-brand-deep-foreground" : "rounded-bl-md bg-muted text-foreground",
          )}
        >
          {m.body}
        </div>
        <time dateTime={m.created_at} className="mt-1 px-1 text-xs tabular-nums text-muted-foreground">
          {timeOf(m.created_at)}
        </time>
      </div>
    </div>
  );
}

/**
 * One conversation (ADR 0016) as a chat: the borrower on the left, staff on the right, automatic
 * notes in the middle, and the borrower beside it. It asks for new messages every `pollMs` while
 * the conversation is not closed and the browser tab is visible. Replies carry an Idempotency-Key
 * that is reused when a send is retried; auditors only read.
 */
export function ChatThread({ ticketId, pollMs = THREAD_POLL_MS }: { ticketId: string; pollMs?: number }) {
  const me = useMe();
  const canAnswer = canAnswerSupport(me.roles);
  const replyId = useId();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState<SupportTicketStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  // undefined while loading, null when it could not be read.
  const [borrower, setBorrower] = useState<Customer | null | undefined>(undefined);
  const attempt = useRef<Attempt<{ ticketId: string; body: string }> | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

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

  const borrowerId = load.kind === "loaded" ? load.ticket.borrower_id : null;
  const readsCustomers = canReadCustomers(me.roles);
  useEffect(() => {
    if (!borrowerId || !readsCustomers) return;
    let live = true;
    void getCustomer(borrowerId).then((r) => {
      if (live) setBorrower(r.ok ? r.data : null);
    });
    return () => {
      live = false;
    };
  }, [borrowerId, readsCustomers]);

  // Keep the newest message in view unless the reader has scrolled up to read history.
  const count = load.kind === "loaded" ? load.ticket.messages.length : 0;
  useLayoutEffect(() => {
    const el = logRef.current;
    if (!el || !count) return;
    if (stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [count]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (load.kind !== "loaded" || sending) return;
    const body = draft.trim();
    if (!body) return setSendError("Write a message first.");
    if (body.length > MAX_MESSAGE) return setSendError(`Keep the reply to ${MAX_MESSAGE} characters.`);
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
      notify.success(STATUS_DONE[next]);
      void fetchTicket(true);
    } else {
      setStatusError(result.message);
      notify.error("Couldn't change the status", result);
    }
  }

  if (load.kind === "loading") return <DetailSkeleton />;
  if (load.kind === "error") {
    return (
      <DetailLayout back={{ href: "/chats", label: "All conversations" }} title="Conversation">
        <ErrorState error={load.error} onRetry={() => void fetchTicket()} title={load.error.status === 404 ? "We couldn't find that conversation" : "Couldn't load this conversation"} />
      </DetailLayout>
    );
  }

  const t = load.ticket;
  const remaining = MAX_MESSAGE - draft.trim().length;
  const borrowerName = borrower?.full_name ?? "Borrower";

  return (
    <DetailLayout
      back={{ href: "/chats", label: "All conversations" }}
      title={t.subject}
      status={<StatusBadge kind="ticket" status={t.status} />}
      meta={
        <span className="flex flex-wrap gap-x-3 gap-y-1">
          <span className="font-mono">{t.reference}</span>
          <span>{CATEGORY_LABELS[t.category] ?? t.category}</span>
          <span>Started {formatDateTime(t.created_at)}</span>
        </span>
      }
      actions={
        canAnswer ? (
          <div className="grid gap-1">
            <div role="group" aria-label="Conversation status" className="inline-flex gap-1 rounded-full bg-card p-1 shadow-soft ring-1 ring-border">
              {SUPPORT_STATUSES.map((s) => {
                const current = t.status === s;
                return (
                  <Button
                    key={s}
                    size="sm"
                    variant="ghost"
                    aria-pressed={current}
                    disabled={statusBusy !== null}
                    onClick={() => void setStatus(s)}
                    className={cn("rounded-full px-3", current && "bg-brand-deep text-brand-deep-foreground hover:bg-brand-deep hover:text-brand-deep-foreground")}
                  >
                    {statusBusy === s ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
                    {CHAT_TABS[s]}
                  </Button>
                );
              })}
            </div>
            {statusError ? (
              <p role="alert" className="text-sm text-destructive">
                {statusError}
              </p>
            ) : null}
          </div>
        ) : null
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="gap-0 py-0">
          <div
            ref={logRef}
            role="log"
            aria-label={`Messages in ${t.reference}`}
            tabIndex={0}
            onScroll={(e) => {
              const el = e.currentTarget;
              stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            }}
            className="grid max-h-[min(62dvh,40rem)] min-h-72 content-start gap-4 overflow-y-auto px-3 py-5 outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring sm:px-6"
          >
            {t.messages.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">No messages in this conversation yet.</p> : null}
            {t.messages.map((m, i) => {
              const day = dayKey(m.created_at);
              const newDay = i === 0 || dayKey(t.messages[i - 1]!.created_at) !== day;
              return (
                <Fragment key={m.id}>
                  {newDay ? (
                    <div className="flex items-center gap-3 py-1 text-xs font-medium text-muted-foreground">
                      <span aria-hidden="true" className="h-px flex-1 bg-border" />
                      <span>{formatIsoDate(day)}</span>
                      <span aria-hidden="true" className="h-px flex-1 bg-border" />
                    </div>
                  ) : null}
                  <Bubble m={m} borrower={borrowerName} />
                </Fragment>
              );
            })}
          </div>

          <div className="border-t border-border p-3 sm:p-4">
            {!canAnswer ? (
              <Alert variant="info" role="note">
                <Eye aria-hidden="true" />
                <AlertDescription>Read-only: auditors can read conversations but can&apos;t reply or change their status.</AlertDescription>
              </Alert>
            ) : t.status === "closed" ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Archive aria-hidden="true" className="size-4 shrink-0" />
                  This conversation is closed. Reopen it to reply.
                </p>
                <Button variant="outline" disabled={statusBusy !== null} onClick={() => void setStatus("open")}>
                  {statusBusy === "open" ? <Loader2 aria-hidden="true" className="animate-spin" /> : <RotateCcw aria-hidden="true" />}
                  Reopen conversation
                </Button>
              </div>
            ) : (
              <form onSubmit={(e) => void send(e)} className="grid gap-2" noValidate>
                <label htmlFor={replyId} className="sr-only">
                  Reply to the borrower
                </label>
                <div className="flex items-end gap-2 rounded-2xl border border-input bg-background p-1.5 pl-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/40">
                  <Textarea
                    id={replyId}
                    value={draft}
                    rows={2}
                    maxLength={MAX_MESSAGE + 200}
                    placeholder="Write a reply… (Ctrl+Enter sends)"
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
                    className="max-h-48 min-h-11 flex-1 resize-y border-0 bg-transparent px-1 shadow-none focus-visible:ring-0 dark:bg-transparent"
                  />
                  <Button type="submit" disabled={sending} className="rounded-xl">
                    {sending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Send aria-hidden="true" />}
                    Send
                  </Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <p id={`${replyId}-hint`} className={cn("text-xs tabular-nums", remaining < 0 ? "font-semibold text-destructive" : "text-muted-foreground")}>
                    {remaining < 0 ? `${-remaining} characters over the limit` : `${remaining} characters left`}. The borrower is told in the app.
                  </p>
                  {sendError ? (
                    <p id={`${replyId}-error`} role="alert" className="text-sm text-destructive">
                      {sendError}
                    </p>
                  ) : null}
                </div>
              </form>
            )}
          </div>
        </Card>

        <aside aria-label="Borrower" className="grid gap-4 lg:sticky lg:top-20">
          <BorrowerCard borrowerId={t.borrower_id} customer={borrower} canOpen={readsCustomers} />
          <DetailCard title="About this chat">
            <DetailList
              className="sm:grid-cols-1"
              items={[
                { label: "Reference", value: <span className="font-mono">{t.reference}</span> },
                { label: "Topic", value: CATEGORY_LABELS[t.category] ?? t.category },
                { label: "Started", value: formatDateTime(t.created_at) },
                { label: "Last activity", value: formatDateTime(t.updated_at) },
              ]}
            />
          </DetailCard>
        </aside>
      </div>
    </DetailLayout>
  );
}

function BorrowerCard({ borrowerId, customer, canOpen }: { borrowerId: string; customer: Customer | null | undefined; canOpen: boolean }) {
  return (
    <DetailCard title="Borrower">
      <div className="grid gap-4">
        {canOpen && customer === undefined ? (
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-full" />
            <Skeleton className="h-4 w-32" />
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-3">
            <PersonAvatar name={customer?.full_name ?? null} size="lg" />
            <div className="grid min-w-0">
              <span className="truncate font-medium text-foreground">{customer?.full_name ?? "Borrower"}</span>
              <span className="truncate font-mono text-xs text-muted-foreground">{customer?.sign_in_phone ?? borrowerId}</span>
            </div>
          </div>
        )}
        {customer ? (
          <DetailList
            className="sm:grid-cols-1"
            items={[
              { label: "Identity", value: <StatusBadge kind="identity" status={customer.identity.status} /> },
              { label: "Email", value: <span className="break-all">{customer.email ?? "—"}</span> },
              { label: "Joined", value: formatDay(customer.created_at) },
            ]}
          />
        ) : null}
        {canOpen ? (
          <Button asChild variant="outline" className="bg-card">
            <Link href={`/customers/${encodeURIComponent(borrowerId)}`}>Open customer profile</Link>
          </Button>
        ) : null}
      </div>
    </DetailCard>
  );
}
