"use client";

import type { Customer, StaffSupportTicketDetail, SupportMessage, SupportTicketStatus } from "@lendwise/api-types";
import { Archive, ArrowLeft, Check, CheckCheck, CircleCheck, Eye, Loader2, MoreVertical, PanelRight, RotateCcw, SendHorizontal } from "lucide-react";
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { ErrorState } from "@/components/app/ErrorState";
import { notify } from "@/components/app/notify";
import { StatusBadge } from "@/components/app/StatusBadge";
import { celebrate } from "@/components/app/SuccessOverlay";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { ApiFailure } from "@/lib/client-api";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { canReadCustomers } from "@/lib/servicing";
import { getCustomer } from "@/lib/servicing-api";
import { canAnswerSupport, CATEGORY_LABELS, changeStatus, dayKey, dayLabel, getTicket, MAX_MESSAGE, mergeMessages, postReply, THREAD_POLL_MS, timeOf } from "@/lib/support";
import { cn } from "@/lib/utils";

import { PersonAvatar } from "../requests/parts";
import { useMe } from "../shell/MeContext";
import { ChatDetails } from "./ChatDetails";
import { STATUS_WORDS } from "./ChatInbox";
import { RecordTitle } from "@/lib/record-title";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; ticket: StaffSupportTicketDetail };

const CLOSED_MESSAGE = "This conversation is closed, so the reply was not sent. Reopen it to reply.";

const STATUS_DONE: Record<SupportTicketStatus, string> = { open: "Conversation reopened", answered: "Marked as answered", closed: "Conversation solved" };

/** Where the details pane sits beside the thread instead of opening as a sheet. */
export const WIDE_QUERY = "(min-width: 1280px)";
const isWide = () => typeof window !== "undefined" && window.matchMedia(WIDE_QUERY).matches;

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** The little corner that makes the first bubble of a run point at its side (WhatsApp tail). */
function Tail({ side, className }: { side: "left" | "right"; className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 8 13" className={cn("absolute top-0 h-[13px] w-2", side === "left" ? "-left-2" : "-right-2 -scale-x-100", className)}>
      <path d="M8 0H1.5C.4 0-.3 1.3.3 2.2L8 13V0z" fill="currentColor" />
    </svg>
  );
}

/**
 * One message, WhatsApp-style: the borrower in white on the left, staff in light brand purple on
 * the right with the sender's name, time and ticks tucked into the bubble's corner. The first
 * bubble of a run from the same person gets a tail; LendWise's automatic notes sit centred.
 */
function Bubble({ m, borrower, read, first }: { m: SupportMessage; borrower: string; read: boolean; first: boolean }) {
  if (m.author === "system") {
    return (
      <div className="flex justify-center px-2 py-1">
        <p className="max-w-md rounded-lg bg-[color-mix(in_oklab,var(--brand-yellow)_40%,var(--card))] px-3 py-1.5 text-center text-xs text-foreground/80 shadow-[0_1px_0.5px_rgb(0_0_0/0.1)] dark:bg-[color-mix(in_oklab,var(--brand-yellow)_15%,var(--card))]">
          <span className="sr-only">LendWise, automatic message: </span>
          {m.body}
          <span className="ml-2 text-muted-foreground tabular-nums">{timeOf(m.created_at)}</span>
        </p>
      </div>
    );
  }
  const staff = m.author === "staff";
  const who = staff ? (m.author_name ?? "LendWise support") : borrower;
  return (
    <div className={cn("flex px-2", staff ? "justify-end" : "justify-start", first ? "mt-2" : "mt-0.5")}>
      <div
        className={cn(
          "relative max-w-[min(34rem,82%)] min-w-0 rounded-lg px-2.5 pt-1.5 pb-1 text-sm leading-relaxed text-foreground shadow-[0_1px_0.5px_rgb(11_20_26/0.13)]",
          staff ? "bg-[color-mix(in_oklab,var(--primary)_14%,var(--card))]" : "bg-card",
          first && (staff ? "rounded-tr-none" : "rounded-tl-none"),
        )}
      >
        {first ? <Tail side={staff ? "right" : "left"} className={staff ? "text-[color-mix(in_oklab,var(--primary)_14%,var(--card))]" : "text-card"} /> : null}
        {first ? <p className={cn("text-xs font-semibold", staff ? "text-primary" : "text-brand-deep dark:text-primary")}>{firstName(who)}</p> : <span className="sr-only">{firstName(who)}: </span>}
        <p className="whitespace-pre-wrap break-words">
          {m.body}
          {/* Room for the time and ticks on the last line, as WhatsApp does. */}
          <span aria-hidden="true" className={cn("inline-block", staff ? "w-[4.75rem]" : "w-12")} />
        </p>
        <span className="float-right -mt-4 flex items-center gap-1 text-[11px] text-muted-foreground">
          <time dateTime={m.created_at} className="tabular-nums">
            {timeOf(m.created_at)}
          </time>
          {staff ? read ? <CheckCheck role="img" aria-label="Read" className="size-4 text-sky-500" /> : <Check role="img" aria-label="Sent" className="size-4" /> : null}
        </span>
      </div>
    </div>
  );
}

/** WhatsApp's chat wallpaper, in our colours: faint doodles over a soft tint. */
const WALLPAPER = "bg-[#efeae2] dark:bg-[#0b141a]";
const DOODLES = {
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cg fill='none' stroke='%23612785' stroke-opacity='0.07' stroke-width='1.5'%3E%3Ccircle cx='12' cy='14' r='5'/%3E%3Cpath d='M50 10h14v10H50z'/%3E%3Cpath d='M20 52c4-6 10-6 14 0'/%3E%3Cpath d='M58 50l6 8 6-8'/%3E%3Ccircle cx='66' cy='70' r='2'/%3E%3C/g%3E%3C/svg%3E\")",
};

export interface ChatThreadProps {
  ticketId: string;
  pollMs?: number;
  /** Phones: back to the inbox. */
  onBack?: () => void;
  /** The conversation was read (it now has no unread borrower messages for this person). */
  onRead?: (ticketId: string, updatedAt: string) => void;
  /** A reply or a status change: the inbox should refresh. */
  onChanged?: () => void;
}

/**
 * The help desk's thread pane (ADR 0016) and its details pane: the borrower on the left, staff on
 * the right with read ticks, automatic notes centred, a day separator per Kampala day and the
 * composer docked at the bottom. It asks for new messages every `pollMs` while the conversation is
 * not closed and the browser tab is visible. Replies carry an Idempotency-Key that is reused when
 * a send is retried; auditors only read.
 */
export function ChatThread({ ticketId, pollMs = THREAD_POLL_MS, onBack, onRead, onChanged }: ChatThreadProps) {
  const me = useMe();
  const canAnswer = canAnswerSupport(me.roles);
  const replyId = useId();
  const detailsId = useId();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState<SupportTicketStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  // undefined while loading, null when it could not be read.
  const [borrower, setBorrower] = useState<Customer | null | undefined>(undefined);
  const attempt = useRef<Attempt<{ ticketId: string; body: string }> | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const fetchTicket = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoad({ kind: "loading" });
      const result = await getTicket(ticketId);
      setNow(new Date());
      if (result.ok) {
        setLoad((current) =>
          current.kind === "loaded" ? { kind: "loaded", ticket: { ...result.data, messages: mergeMessages(current.ticket.messages, result.data.messages) } } : { kind: "loaded", ticket: result.data },
        );
        // Reading a conversation marks its borrower messages read (auditors only look).
        if (canAnswer) onRead?.(ticketId, result.data.updated_at);
      } else if (!quiet) setLoad({ kind: "error", error: result });
    },
    // onRead is a stable setter from the help desk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ticketId, canAnswer],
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
      setLoad((l) =>
        l.kind === "loaded"
          ? {
              kind: "loaded",
              ticket: { ...l.ticket, status: "answered", unread_count: l.ticket.unread_count + 1, updated_at: result.data.created_at, messages: mergeMessages(l.ticket.messages, [result.data]) },
            }
          : l,
      );
      notify.success("Reply sent", "The borrower is told in the app.");
      onChanged?.();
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
      if (next === "closed") celebrate({ title: "Conversation solved", description: "It moves to Closed. Reopen it any time the borrower needs more help." });
      else notify.success(STATUS_DONE[next]);
      onChanged?.();
      void fetchTicket(true);
    } else {
      setStatusError(result.message);
      notify.error("Couldn't change the status", result);
    }
  }

  function toggleDetails() {
    if (isWide()) setDetailsOpen((open) => !open);
    else setSheetOpen(true);
  }

  if (load.kind === "loading") {
    return (
      <section aria-label="Conversation" className="flex min-h-0 flex-1 flex-col" role="status">
        <span className="sr-only">Loading the conversation…</span>
        <div className="flex h-16 items-center gap-3 border-b border-border px-4">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="grid flex-1 content-end gap-4 p-6">
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="ml-auto h-12 w-1/2" />
        </div>
      </section>
    );
  }
  if (load.kind === "error") {
    return (
      <section aria-label="Conversation" className="flex min-h-0 flex-1 flex-col">
        {onBack ? <BackBar onBack={onBack} /> : null}
        <div className="p-4 sm:p-6">
          <ErrorState error={load.error} onRetry={() => void fetchTicket()} title={load.error.status === 404 ? "We couldn't find that conversation" : "Couldn't load this conversation"} />
        </div>
      </section>
    );
  }

  const t = load.ticket;
  const remaining = MAX_MESSAGE - draft.trim().length;
  const borrowerName = borrower?.full_name ?? "Borrower";
  // The borrower has read every staff message except the newest `unread_count` ones.
  const staffIds = t.messages.filter((m) => m.author === "staff").map((m) => m.id);
  const unreadStaff = new Set(staffIds.slice(staffIds.length - t.unread_count));
  const otherStatuses = (["open", "answered"] as const).filter((s) => s !== t.status);

  return (
    <>
      <section aria-labelledby={`${detailsId}-title`} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 shrink-0 items-center gap-2 border-b border-border px-2 py-2 sm:px-4">
          <RecordTitle title={borrower?.full_name ?? null} />
          {onBack ? (
            <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to inbox" className="lg:hidden">
              <ArrowLeft aria-hidden="true" />
            </Button>
          ) : null}
          <PersonAvatar name={borrower?.full_name ?? null} size="lg" />
          <div className="grid min-w-0 flex-1 gap-0.5">
            <h2 id={`${detailsId}-title`} className="truncate text-sm font-semibold text-foreground">
              {borrowerName}
              <span className="sr-only">{`: ${STATUS_WORDS[t.status]}`}</span>
            </h2>
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={`${t.subject} · ${t.reference}`}>
              <StatusBadge kind="ticket" status={t.status} className="h-5 px-2 text-[11px]" />
              <span className="min-w-0 truncate">
                <span className="font-medium text-foreground/80">{t.subject}</span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono">{t.reference}</span>
                <span className="hidden sm:inline">
                  <span aria-hidden="true"> · </span>
                  {CATEGORY_LABELS[t.category] ?? t.category}
                </span>
              </span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {canAnswer ? (
              t.status === "closed" ? (
                <Button variant="outline" size="sm" className="bg-card" disabled={statusBusy !== null} onClick={() => void setStatus("open")}>
                  {statusBusy === "open" ? <Loader2 aria-hidden="true" className="animate-spin" /> : <RotateCcw aria-hidden="true" />}
                  Reopen
                </Button>
              ) : (
                <Button variant="outline" size="sm" className="bg-card" disabled={statusBusy !== null} onClick={() => void setStatus("closed")}>
                  {statusBusy === "closed" ? <Loader2 aria-hidden="true" className="animate-spin" /> : <CircleCheck aria-hidden="true" />}
                  <span className="max-sm:sr-only">Solved</span>
                </Button>
              )
            ) : null}
            {canAnswer && t.status !== "closed" ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="More actions" disabled={statusBusy !== null}>
                    <MoreVertical aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {otherStatuses.map((s) => (
                    <DropdownMenuItem key={s} onSelect={() => void setStatus(s)}>
                      Mark as {STATUS_WORDS[s].toLowerCase()}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            <Button variant="ghost" size="icon" onClick={toggleDetails} aria-label="Show or hide details" title="Show or hide details">
              <PanelRight aria-hidden="true" />
            </Button>
          </div>
        </header>
        {statusError ? (
          <p role="alert" className="border-b border-border bg-destructive/5 px-4 py-2 text-sm text-destructive">
            {statusError}
          </p>
        ) : null}

        <div
          ref={logRef}
          role="log"
          aria-label={`Messages in ${t.reference}`}
          tabIndex={0}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          style={DOODLES}
          className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto px-2 py-4 outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring sm:px-8", WALLPAPER)}
        >
          {t.messages.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">No messages in this conversation yet.</p> : null}
          <div className="mt-auto" />
          {t.messages.map((m, i) => {
            const day = dayKey(m.created_at);
            const prev = t.messages[i - 1];
            const newDay = i === 0 || dayKey(prev!.created_at) !== day;
            const first = newDay || prev!.author !== m.author || (m.author === "staff" && prev!.author_name !== m.author_name);
            return (
              <Fragment key={m.id}>
                {newDay ? (
                  <div className="sticky top-0 z-10 flex justify-center py-2">
                    <span className="rounded-lg bg-card px-3 py-1 text-xs font-medium text-muted-foreground uppercase shadow-[0_1px_0.5px_rgb(11_20_26/0.13)]">{dayLabel(day, now)}</span>
                  </div>
                ) : null}
                <Bubble m={m} borrower={borrowerName} read={!unreadStaff.has(m.id)} first={first} />
              </Fragment>
            );
          })}
        </div>

        <div className="shrink-0 border-t border-border bg-muted/60 px-3 py-2.5 sm:px-4 dark:bg-card">
          {!canAnswer ? (
            <p role="note" className="flex items-center gap-2 py-1 text-sm text-muted-foreground">
              <Eye aria-hidden="true" className="size-4 shrink-0" />
              Read-only: auditors can read conversations but can&apos;t reply or change their status.
            </p>
          ) : t.status === "closed" ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Archive aria-hidden="true" className="size-4 shrink-0" />
                This conversation is closed. Reopen it to reply.
              </p>
              <Button variant="outline" className="bg-card" disabled={statusBusy !== null} onClick={() => void setStatus("open")}>
                {statusBusy === "open" ? <Loader2 aria-hidden="true" className="animate-spin" /> : <RotateCcw aria-hidden="true" />}
                Reopen conversation
              </Button>
            </div>
          ) : (
            <form onSubmit={(e) => void send(e)} className="grid gap-1.5" noValidate>
              <label htmlFor={replyId} className="sr-only">
                Reply to the borrower
              </label>
              <div className="flex items-end gap-2">
                <div className="flex min-w-0 flex-1 items-end rounded-3xl bg-card px-3 shadow-[0_1px_0.5px_rgb(11_20_26/0.1)] ring-1 ring-border focus-within:ring-2 focus-within:ring-ring">
                  <Textarea
                    id={replyId}
                    value={draft}
                    rows={1}
                    maxLength={MAX_MESSAGE + 200}
                    placeholder={`Message ${firstName(borrowerName)}… (Ctrl+Enter sends)`}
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
                    className="max-h-40 min-h-11 flex-1 resize-none border-0 bg-transparent px-1 py-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
                  />
                </div>
                <Button type="submit" size="icon" disabled={sending} aria-label="Send" className="size-11 shrink-0 rounded-full shadow-sm">
                  {sending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <SendHorizontal aria-hidden="true" />}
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
      </section>

      {detailsOpen ? (
        <aside aria-labelledby={`${detailsId}-details`} className="hidden w-72 shrink-0 flex-col border-l border-border bg-card xl:flex">
          <ChatDetails ticket={t} customer={readsCustomers ? borrower : null} onClose={() => setDetailsOpen(false)} headingId={`${detailsId}-details`} />
        </aside>
      ) : null}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="flex w-[min(22rem,100vw)] flex-col gap-0 p-0 sm:max-w-sm" showCloseButton={false}>
          <SheetTitle className="sr-only">Customer details</SheetTitle>
          <SheetDescription className="sr-only">Who {borrowerName} is, their loans and this chat.</SheetDescription>
          <ChatDetails ticket={t} customer={readsCustomers ? borrower : null} onClose={() => setSheetOpen(false)} headingId={`${detailsId}-sheet`} />
        </SheetContent>
      </Sheet>
    </>
  );
}

function BackBar({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex h-14 items-center border-b border-border px-2 lg:hidden">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft aria-hidden="true" />
        Back to inbox
      </Button>
    </div>
  );
}
