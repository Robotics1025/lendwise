"use client";

import type { StaffSupportTicket, StaffSupportTicketDetail, SupportMessage } from "@lendwise/api-types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { initials, useMe } from "@/components/shell/MeContext";
import { useBorrowerNames } from "@/components/useBorrowerNames";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/kit";
import { customerRef } from "@/components/customers/data";
import { toast } from "@/lib/alerts";
import { newIdempotencyKey } from "@/lib/idempotency";
import { CATEGORY_LABELS, INBOX_POLL_MS, MAX_MESSAGE, THREAD_POLL_MS, canAnswerSupport, changeStatus, dayKey, getTicket, listTickets, mergeMessages, postReply, timeOf } from "@/lib/support";
import { cn } from "@/lib/utils";

type Filter = "all" | "unread" | "resolved";
const TONES = ["bg-lavender-100 text-brand", "bg-green-bg text-green", "bg-[#fff4dc] text-[#8a5a00]"];
const tone = (id: string) => TONES[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % TONES.length];

const longDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", day: "numeric", month: "long", year: "numeric" });
function listTime(iso: string, now: Date) {
  const k = dayKey(iso);
  if (k === dayKey(now.toISOString())) return timeOf(iso);
  if (k === dayKey(new Date(now.getTime() - 86_400_000).toISOString())) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", day: "numeric", month: "short" }).format(new Date(iso));
}

function Avatar({ id, name, size = 48 }: { id: string; name: string; size?: number }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full text-sm font-medium", tone(id))} style={{ width: size, height: size }}>
      {initials(name)}
    </span>
  );
}

/** Figma "LendWise / Support": conversations on the left, the open chat on the right. */
export function Support({ initial }: { initial?: string }) {
  const me = useMe();
  const answers = canAnswerSupport(me.roles);
  const [tickets, setTickets] = useState<StaffSupportTicket[] | null | "error">(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(initial ?? null);
  const [thread, setThread] = useState<StaffSupportTicketDetail | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const end = useRef<HTMLDivElement>(null);

  const fetchInbox = useCallback(async () => {
    const r = await listTickets(null, null, 100);
    setTickets(r.ok ? r.data.items : (t) => (Array.isArray(t) ? t : "error"));
    setNow(new Date());
  }, []);
  useEffect(() => {
    void fetchInbox();
    const t = setInterval(() => {
      if (!document.hidden) void fetchInbox();
    }, INBOX_POLL_MS);
    return () => clearInterval(t);
  }, [fetchInbox]);

  useEffect(() => {
    if (!openId) return;
    let live = true;
    setThread(null);
    setMessages([]);
    const load = async () => {
      const r = await getTicket(openId);
      if (!live || !r.ok) return;
      setThread(r.data);
      setMessages((m) => mergeMessages(m, r.data.messages));
    };
    void load();
    const t = setInterval(() => {
      if (!document.hidden) void load();
    }, THREAD_POLL_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [openId]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  const list = useMemo(() => (Array.isArray(tickets) ? tickets : []), [tickets]);
  const names = useBorrowerNames(list.map((t) => t.borrower_id));
  const nameOf = (t: StaffSupportTicket) => names[t.borrower_id] ?? "Customer";
  const labelOf = (t: StaffSupportTicket) => names[t.borrower_id] ?? `Customer · ${t.reference}`;
  const shown = list.filter((t) => {
    if (filter === "resolved" ? t.status !== "closed" : filter === "unread" ? t.staff_unread_count === 0 || t.status === "closed" : false) return false;
    const q = query.trim().toLowerCase();
    return !q || `${nameOf(t)} ${t.subject} ${t.reference} ${t.last_message?.body ?? ""}`.toLowerCase().includes(q);
  });
  const current = list.find((t) => t.id === openId) ?? thread;
  const closed = (thread ?? current)?.status === "closed";

  async function send() {
    const body = draft.trim();
    if (!openId || !body || busy) return;
    setBusy(true);
    setError(null);
    const r = await postReply(openId, body, newIdempotencyKey("reply"));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setDraft("");
    setMessages((m) => mergeMessages(m, [r.data]));
    void fetchInbox();
  }

  async function toggle() {
    if (!openId || !current) return;
    setBusy(true);
    const r = await changeStatus(openId, current.status === "closed" ? "open" : "closed", newIdempotencyKey("status"));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setThread((t) => (t ? { ...t, status: r.data.status } : t));
    void toast(r.data.status === "closed" ? "Conversation resolved" : "Conversation reopened");
    void fetchInbox();
  }

  let lastDay = "";
  return (
    <div className="-mx-4 -mb-10 -mt-8 flex h-[calc(100dvh-64px)] bg-surface md:-mx-8 md:h-[calc(100dvh-98px)] xl:-mx-16">
      <section aria-label="Conversations" className={cn("flex w-full shrink-0 flex-col border-r border-[#e7e5ed] md:w-[280px] xl:w-[360px]", openId && "hidden md:flex")}>
        <div className="border-b border-[#e7e5ed] px-5 pb-5 pt-6">
          <h1 className="text-[28px] font-semibold text-ink">Messages</h1>
          <label className="mt-4 flex h-11 items-center gap-2.5 rounded-xl border border-transparent bg-canvas px-3 focus-within:border-brand">
            <Icon name="search-normal" className="size-5 text-ink" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search messages..."
              aria-label="Search messages"
              className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-2 outline-none focus:outline-none focus-visible:outline-none"
            />
          </label>
          <div role="tablist" aria-label="Message filters" className="mt-4 grid grid-cols-3 gap-2.5">
            {(["all", "unread", "resolved"] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={cn("h-9 rounded-lg text-xs capitalize", filter === f ? "bg-lavender-100 font-medium text-brand" : "text-ink-2 hover:bg-canvas")}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          {tickets === null ? (
            <li className="p-5">
              <Skeleton className="h-14 w-full" />
            </li>
          ) : null}
          {tickets === "error" ? <li className="p-5 text-sm text-ink-2">Couldn&apos;t load messages. They&apos;ll retry shortly.</li> : null}
          {Array.isArray(tickets) && shown.length === 0 ? (
            <li className="grid justify-items-center gap-3 px-6 py-16 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-lavender-100">
                <Icon name="message" className="text-brand" />
              </span>
              <p className="text-base font-semibold text-ink">{filter === "resolved" ? "No resolved conversations" : "No messages"}</p>
              <p className="text-xs text-ink-2">Customer conversations will appear here.</p>
            </li>
          ) : null}
          {shown.map((t) => (
            <li key={t.id} className="border-b border-[#e7e5ed]">
              <button
                type="button"
                onClick={() => setOpenId(t.id)}
                aria-current={openId === t.id}
                className={cn("flex w-full items-center gap-3 px-5 py-5 text-left", openId === t.id ? "bg-lavender-100" : "hover:bg-canvas")}
              >
                <Avatar id={t.borrower_id} name={nameOf(t)} />
                <span className="flex min-w-0 flex-1 flex-col gap-2">
                  <span className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-semibold text-ink">{labelOf(t)}</span>
                    <span className="shrink-0 text-[10px] text-ink-2">{listTime(t.last_message?.created_at ?? t.updated_at, now)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs text-ink-2">{t.last_message?.body ?? t.subject}</span>
                    {t.staff_unread_count > 0 && t.status !== "closed" ? (
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] font-medium text-white">{t.staff_unread_count}</span>
                    ) : null}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="Conversation" className={cn("min-w-0 flex-1 flex-col", openId ? "flex" : "hidden md:flex")}>
        {current ? (
          <>
            <header className="flex h-[88px] shrink-0 items-center gap-3 border-b border-[#e7e5ed] px-4 sm:px-7">
              <button type="button" onClick={() => setOpenId(null)} className="shrink-0 text-sm text-brand md:hidden">
                Back
              </button>
              <Avatar id={current.borrower_id} name={nameOf(current)} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-semibold text-ink">{nameOf(current)}</p>
                <p className="truncate text-xs text-ink-2">
                  {CATEGORY_LABELS[current.category]} · {customerRef(current.borrower_id)}
                </p>
              </div>
              {answers ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggle()}
                  className="flex h-[38px] shrink-0 items-center justify-center gap-2 rounded-xl border border-line px-3 text-sm text-ink hover:bg-canvas disabled:opacity-50 sm:w-[130px]"
                >
                  <Icon name="tick-circle" className="size-[18px]" />
                  {closed ? "Reopen" : "Resolve"}
                </button>
              ) : null}
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto bg-[#f1f0f5] px-4 py-6 sm:px-7">
              {thread === null ? <Skeleton className="h-20 w-[430px] max-w-full" /> : null}
              <ol className="grid gap-[18px]">
                {messages.map((m) => {
                  const day = dayKey(m.created_at);
                  const sep = day !== lastDay;
                  lastDay = day;
                  const mine = m.author !== "borrower";
                  return (
                    <li key={m.id} className="grid gap-[18px]">
                      {sep ? <span className="mx-auto rounded-lg bg-surface px-[22px] py-1.5 text-[11px] text-ink">{longDay.format(new Date(m.created_at))}</span> : null}
                      <div className={cn("max-w-[min(85%,430px)] rounded-xl px-3.5 pb-2 pt-2.5", mine ? "ml-auto bg-lavender-200" : "bg-surface")}>
                        <p className="whitespace-pre-wrap break-words text-sm text-ink">{m.body}</p>
                        <p className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-ink-2">
                          {mine && m.author_name ? `${m.author_name} · ` : ""}
                          {timeOf(m.created_at)}
                          {mine ? <span className="text-xs text-brand">✓✓</span> : null}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <div ref={end} />
            </div>
            <form
              className="flex h-[88px] shrink-0 items-center gap-3 border-t border-[#e7e5ed] px-4 sm:gap-[18px] sm:px-7"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <input
                value={draft}
                maxLength={MAX_MESSAGE}
                onChange={(e) => setDraft(e.target.value)}
                disabled={closed || !answers}
                aria-label="Message"
                placeholder={!answers ? "Auditors can read conversations only" : closed ? "Conversation resolved · Reopen to reply" : "Type a message..."}
                className="h-12 min-w-0 flex-1 rounded-full border border-transparent bg-canvas px-[18px] text-sm text-ink placeholder:text-ink-2 outline-none focus:border-brand focus:outline-none focus-visible:outline-none disabled:placeholder:text-[#a9a8b3]"
              />
              <button
                type="submit"
                aria-label="Send"
                disabled={closed || !answers || busy || !draft.trim()}
                className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand disabled:bg-lavender-300"
              >
                <Icon name="send" className="size-[17px] text-white" />
              </button>
            </form>
            {error ? (
              <p role="alert" className="px-4 pb-2 text-xs text-red sm:px-7">
                {error}
              </p>
            ) : null}
          </>
        ) : (
          <div className="grid flex-1 place-content-center justify-items-center gap-3 bg-[#f1f0f5] text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-lavender-100">
              <Icon name="message" className="text-brand" />
            </span>
            <p className="text-base font-semibold text-ink">Select a conversation</p>
            <p className="text-xs text-ink-2">Choose a message on the left to read and reply.</p>
          </div>
        )}
      </section>
    </div>
  );
}
