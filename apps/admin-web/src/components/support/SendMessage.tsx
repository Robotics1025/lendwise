"use client";

import type { CustomerSummary } from "@lendwise/api-types";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { customerRef, useAllCustomers } from "@/components/customers/data";
import { useMe } from "@/components/shell/MeContext";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Avatar, Button, Card, PageHeading, Person, StatusPill, Tabs, type Pill } from "@/components/ui/kit";
import { alertDone, confirmAction, working } from "@/lib/alerts";
import { listApplications, type ApiFailure } from "@/lib/client-api";
import { phoneText } from "@/lib/money";
import { can } from "@/lib/roles";
import { listStaffMessages, sendStaffMessage, type MessageChannel, type SkipReason, type StaffMessage } from "@/lib/servicing-api";
import { cn } from "@/lib/utils";

/** The same limits the API enforces. */
const SMS_MAX = 459;
const TITLE_MAX = 65;
const PUSH_MAX = 240;
const MAX_RECIPIENTS = 500;
const smsCount = (n: number) => (n === 0 ? 0 : n <= 160 ? 1 : Math.ceil(n / 153));

const CHANNELS: { value: MessageChannel; label: string; hint: string; icon: IconName }[] = [
  { value: "push", label: "Push notification", hint: "Pops up on their phone from the LendWise app", icon: "notification" },
  { value: "sms", label: "SMS", hint: "A text to their registered phone number", icon: "message" },
];

type Group = "all" | "not_borrowed" | "borrowed" | "unverified" | "pick";
const GROUPS: { value: Group; label: string; hint: string; icon: IconName }[] = [
  { value: "not_borrowed", label: "Not yet borrowed", hint: "Signed up but never asked for a loan", icon: "user-add" },
  { value: "borrowed", label: "Have borrowed", hint: "Asked for at least one loan", icon: "money-recive" },
  { value: "unverified", label: "ID not verified", hint: "Identity check not finished", icon: "security-user" },
  { value: "all", label: "All customers", hint: "Everyone who signed up", icon: "customers" },
  { value: "pick", label: "Choose customers", hint: "Tick the people to include", icon: "tick-circle" },
];

const SKIP: Record<SkipReason, string> = {
  not_found: "not found",
  no_phone: "no phone number",
  no_app: "no app with notifications on",
  push_turned_off: "turned push off",
  no_marketing_consent: "did not agree to promotions",
  already_sent: "already sent",
};

const STATUS: Record<StaffMessage["status"], Pill> = {
  sent: { label: "Sent", tone: "green" },
  sending: { label: "Sending", tone: "amber" },
  failed: { label: "Not sent", tone: "red" },
  skipped: { label: "Skipped", tone: "grey" },
};

/** The delivery log keeps a push as "title\nbody" and an SMS as its body. */
const split = (m: StaffMessage) => {
  if (m.channel !== "push") return { title: "", body: m.detail };
  const i = m.detail.indexOf("\n");
  return i < 0 ? { title: m.detail, body: "" } : { title: m.detail.slice(0, i), body: m.detail.slice(i + 1) };
};
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const nameOf = (c: CustomerSummary) => c.full_name ?? "Name not given yet";
const matches = (c: CustomerSummary, q: string) => `${c.full_name ?? ""} ${c.phone ?? ""} ${c.phone ? phoneText(c.phone) : ""} ${customerRef(c.id)}`.toLowerCase().includes(q);

/** A numbered step of the composer. */
function Step({ n, title, children, aside }: { n: number; title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-lavender-100 text-xs font-semibold text-brand">{n}</span>
        <h2 className="min-w-0 flex-1 text-base font-semibold text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A selectable card used for the channel and the group. */
function Choice({ on, onPick, icon, label, hint, badge, name }: { on: boolean; onPick: () => void; icon: IconName; label: string; hint: string; badge?: ReactNode; name: string }) {
  return (
    <label className={cn("relative flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors", on ? "border-brand bg-[#f5f4ff]" : "border-line hover:border-lavender-300")}>
      <input type="radio" name={name} checked={on} onChange={onPick} className="sr-only" />
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors", on ? "bg-brand text-white" : "bg-canvas text-ink")}>
        <Icon name={icon} className="size-5" />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
          {label}
          {badge}
        </span>
        <span className="text-xs text-ink-2">{hint}</span>
      </span>
      <span className={cn("mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border-2", on ? "border-brand" : "border-lavender-300")}>
        {on ? <span className="size-2 rounded-full bg-brand" /> : null}
      </span>
    </label>
  );
}

/** Search box with a dropdown of customers; `multi` keeps it open and ticks people. */
function CustomerSearch({ customers, picked, onPick, multi }: { customers: CustomerSummary[]; picked: Set<string>; onPick: (c: CustomerSummary) => void; multi?: boolean }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const q = query.trim().toLowerCase();
  const found = (q ? customers.filter((c) => matches(c, q)) : customers).slice(0, 30);
  return (
    <div ref={box} className="relative">
      <label className="flex h-12 items-center gap-3 rounded-xl border border-line bg-surface px-4 focus-within:border-brand">
        <Icon name="search-normal" className="size-4 text-ink-2" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value.slice(0, 100));
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Search name, phone or customer ID…"
          aria-label="Find a customer"
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-2 focus-visible:outline-none"
        />
      </label>
      {open ? (
        <ul
          role="listbox"
          aria-multiselectable={multi}
          className="absolute inset-x-0 top-[52px] z-20 max-h-80 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-[0_12px_32px_rgba(0,0,0,0.10)]"
        >
          {found.length === 0 ? (
            <li className="px-3 py-4 text-center text-xs text-ink-2">No customer matches “{query}”.</li>
          ) : (
            found.map((c) => {
              const on = picked.has(c.id);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={on}
                    onClick={() => {
                      onPick(c);
                      if (!multi) {
                        setQuery("");
                        setOpen(false);
                      }
                    }}
                    className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-lavender-100", on && "bg-[#f5f4ff]")}
                  >
                    <span className="min-w-0 flex-1">
                      <Person name={nameOf(c)} detail={`${phoneText(c.phone)} · ${customerRef(c.id)}`} size={36} />
                    </span>
                    {multi ? (
                      <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-md border-2", on ? "border-brand bg-brand text-white" : "border-lavender-300")}>
                        {on ? <Icon name="tick-circle" className="size-3.5" /> : null}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}

/** What the customer will see: a lock-screen notification, or an SMS thread. */
function PhonePreview({ channel, title, body }: { channel: MessageChannel; title: string; body: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
  }, []);
  const time = now ? now.toLocaleTimeString("en-GB", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit" }) : "--:--";
  const day = now ? now.toLocaleDateString("en-GB", { timeZone: "Africa/Kampala", weekday: "long", day: "numeric", month: "long" }) : "";
  return (
    <div className="mx-auto w-[248px] rounded-[44px] bg-[#1b1a2e] p-[10px] shadow-[0_24px_48px_rgba(27,26,46,0.22)]">
      <div className="relative h-[480px] overflow-hidden rounded-[36px]" style={{ background: channel === "push" ? "linear-gradient(160deg,#7b76ff 0%,#5954ff 45%,#2d2a8f 100%)" : "#f7f7fb" }}>
        <span className="absolute left-1/2 top-2.5 h-[22px] w-[84px] -translate-x-1/2 rounded-full bg-[#1b1a2e]" />
        {channel === "push" ? (
          <div className="px-3 pt-14 text-white">
            <p className="text-center text-xs opacity-80">{day}</p>
            <p className="text-center text-[52px] font-semibold leading-none">{time}</p>
            <div key="push" className="lw-rise mt-10 rounded-2xl bg-white/85 p-3 text-ink backdrop-blur">
              <div className="flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-md bg-brand">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo-mark.svg" alt="" width={12} height={12} className="brightness-0 invert" />
                </span>
                <span className="flex-1 text-[11px] font-medium uppercase tracking-wide text-ink-2">LendWise</span>
                <span className="text-[11px] text-ink-2">now</span>
              </div>
              <p className={cn("mt-2 break-words text-[13px] font-semibold", !title && "text-ink-2")}>{title || "Notification title"}</p>
              <p className={cn("mt-0.5 line-clamp-4 break-words text-[12px] leading-snug", body ? "text-ink" : "text-ink-2")}>{body || "Your message shows here."}</p>
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col pt-10">
            <div className="flex flex-col items-center gap-1 border-b border-line bg-white pb-3">
              <span className="flex size-10 items-center justify-center rounded-full bg-lavender-100 text-sm font-semibold text-brand">LW</span>
              <span className="text-xs font-medium text-ink">LendWise</span>
            </div>
            <div className="flex-1 px-3 pt-4">
              <p className="text-center text-[10px] text-ink-2">Text message · Today {time}</p>
              <p
                key="sms"
                className={cn("lw-rise mt-2 max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-[#e9e9ef] px-3 py-2 text-[12px] leading-snug", body ? "text-ink" : "text-ink-2")}
              >
                {body || "Your message shows here."}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Support > Send message: a push notification or an SMS to one customer or a group, and what was sent. */
export function SendMessage({ initial }: { initial?: string }) {
  const me = useMe();
  const allowed = can(me.roles, "sendMessages");
  const { load } = useAllCustomers();
  const customers = useMemo(() => (load.kind === "loaded" ? load.items : []), [load]);
  const byId = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const [applied, setApplied] = useState<Set<string> | null>(null);

  const [channel, setChannel] = useState<MessageChannel>("push");
  const [mode, setMode] = useState<"one" | "group">("one");
  const [one, setOne] = useState<CustomerSummary | null>(null);
  const [group, setGroup] = useState<Group>("not_borrowed");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [promotion, setPromotion] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<StaffMessage[] | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [tab, setTab] = useState<"all" | MessageChannel>("all");

  useEffect(() => {
    if (initial && !one && byId.has(initial)) setOne(byId.get(initial)!);
  }, [initial, byId, one]);

  // Who has ever asked for a loan, to split customers into borrowed / not yet borrowed.
  useEffect(() => {
    void (async () => {
      const ids = new Set<string>();
      let cursor: string | null = null;
      for (let i = 0; i < 20; i++) {
        const r = await listApplications({ limit: 100, cursor });
        if (!r.ok) break;
        r.data.items.forEach((a) => ids.add(a.borrower_id));
        cursor = r.data.next_cursor;
        if (!cursor) break;
      }
      setApplied(ids);
    })();
  }, []);

  const refresh = useCallback(async () => {
    setError(null);
    const r = await listStaffMessages();
    if (r.ok) setHistory(r.data.items);
    else setError(r);
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const members = useMemo(() => {
    const of = (g: Group): CustomerSummary[] => {
      if (g === "all") return customers;
      if (g === "unverified") return customers.filter((c) => c.identity_status !== "verified");
      if (g === "pick") return customers.filter((c) => picked.has(c.id));
      if (!applied) return [];
      return customers.filter((c) => (g === "borrowed" ? applied.has(c.id) : !applied.has(c.id)));
    };
    return Object.fromEntries(GROUPS.map((g) => [g.value, of(g.value)])) as Record<Group, CustomerSummary[]>;
  }, [customers, applied, picked]);

  const recipients = mode === "one" ? (one ? [one] : []) : members[group];
  const groupsReady = load.kind === "loaded" && applied !== null;
  const body = text.trim();
  const head = title.trim();
  const max = channel === "sms" ? SMS_MAX : PUSH_MAX;
  const fits = body.length > 0 && body.length <= max && (channel === "sms" || (head.length > 0 && head.length <= TITLE_MAX));
  const tooMany = recipients.length > MAX_RECIPIENTS;
  const ready = allowed && recipients.length > 0 && !tooMany && fits && !busy;

  function togglePick(c: CustomerSummary) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(c.id)) next.delete(c.id);
      else next.add(c.id);
      return next;
    });
  }

  function reset() {
    setTitle("");
    setText("");
    setOne(null);
    setPicked(new Set());
    setPromotion(false);
  }

  async function send() {
    if (!ready) return;
    const who = recipients.length === 1 ? nameOf(recipients[0]) : `${recipients.length} customers`;
    const what = channel === "sms" ? `${recipients.length * smsCount(body.length)} SMS` : "push notifications";
    const extra = promotion ? " Customers who did not agree to promotions are skipped." : "";
    if (!(await confirmAction(`Send to ${who}?`, `This sends ${what === "push notifications" && recipients.length === 1 ? "a push notification" : what}. It cannot be taken back.${extra}`, "Send")))
      return;
    setBusy(true);
    const r = await working(
      recipients.length === 1 ? "Sending your message…" : `Sending to ${recipients.length} customers…`,
      () =>
        sendStaffMessage({ borrower_ids: recipients.map((c) => c.id), channel, title: channel === "push" ? head : "", text: body, purpose: promotion ? "promotion" : "service" }, crypto.randomUUID()),
      "send",
    );
    setBusy(false);
    if (!r.ok) {
      void alertDone("Message not sent", r.detail ?? r.message, "error");
      return;
    }
    const { sent, failed, skipped } = r.data;
    void refresh();
    if (recipients.length === 1 && sent === 1) {
      void alertDone(channel === "sms" ? "SMS sent" : "Notification sent", `${nameOf(recipients[0])} will get it in a moment.`);
      reset();
      return;
    }
    const reasons = Object.entries(
      skipped.reduce<Record<string, number>>((acc, s) => {
        acc[s.reason] = (acc[s.reason] ?? 0) + 1;
        return acc;
      }, {}),
    )
      .map(([k, n]) => `${n} ${SKIP[k as SkipReason]}`)
      .join(", ");
    const lines = [`${sent} sent`, failed ? `${failed} not accepted by the provider` : "", skipped.length ? `${skipped.length} skipped (${reasons})` : ""].filter(Boolean).join(" · ");
    void alertDone(sent > 0 ? "Messages sent" : "Nothing was sent", lines, sent > 0 ? "success" : "warning");
    if (sent > 0) reset();
  }

  const columns: Column<StaffMessage>[] = [
    {
      id: "customer",
      header: "Customer",
      sort: (m) => (byId.get(m.borrower_id)?.full_name ?? "").toLowerCase(),
      cell: (m) => {
        const c = byId.get(m.borrower_id);
        return <Person name={c ? nameOf(c) : "Customer"} detail={c ? phoneText(c.phone) : customerRef(m.borrower_id)} />;
      },
    },
    {
      id: "type",
      header: "Type",
      sort: (m) => m.channel,
      cell: (m) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-lavender-100 px-2.5 py-1 text-xs font-medium text-brand">
          <Icon name={m.channel === "sms" ? "message" : "notification"} className="size-3.5" />
          {m.channel === "sms" ? "SMS" : "Push"}
        </span>
      ),
    },
    {
      id: "message",
      header: "Message",
      className: "max-w-[420px]",
      cell: (m) => {
        const { title: t, body: b } = split(m);
        return (
          <div className="min-w-0">
            {t ? <p className="truncate text-sm font-medium text-ink">{t}</p> : null}
            <p className="line-clamp-2 text-sm text-ink-2">{b}</p>
          </div>
        );
      },
    },
    { id: "status", header: "Status", sort: (m) => m.status, cell: (m) => <StatusPill status={STATUS[m.status]} /> },
    { id: "sent", header: "Sent", className: "whitespace-nowrap", sort: (m) => m.sent_at, cell: (m) => when(m.sent_at) },
  ];

  const count = (n: number) => (
    <span className="rounded-full bg-lavender-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-brand">{groupsReady || mode === "one" ? n.toLocaleString("en-GB") : "…"}</span>
  );

  return (
    <div className="grid gap-8">
      <PageHeading title="Send message" description="Reach one customer or a whole group with a push notification or an SMS. Everything sent is listed below." />

      {allowed ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="grid gap-8 p-6 md:p-8">
            <Step n={1} title="How to send">
              <div className="grid gap-3 md:grid-cols-2">
                {CHANNELS.map((c) => (
                  <Choice key={c.value} name="channel" on={channel === c.value} onPick={() => setChannel(c.value)} icon={c.icon} label={c.label} hint={c.hint} />
                ))}
              </div>
            </Step>

            <Step
              n={2}
              title="Who gets it"
              aside={
                <div role="tablist" aria-label="Audience" className="flex rounded-xl bg-canvas p-1">
                  {(
                    [
                      ["one", "One customer"],
                      ["group", "A group"],
                    ] as const
                  ).map(([v, l]) => (
                    <button
                      key={v}
                      type="button"
                      role="tab"
                      aria-selected={mode === v}
                      onClick={() => setMode(v)}
                      className={cn(
                        "h-8 rounded-lg px-3 text-xs font-medium transition-colors",
                        mode === v ? "bg-surface text-brand shadow-[0_1px_3px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink",
                      )}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              }
            >
              {load.kind === "loading" ? (
                <div className="h-12 animate-pulse rounded-xl bg-canvas" />
              ) : mode === "one" ? (
                one ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-4 py-3">
                    <Person name={nameOf(one)} detail={`${phoneText(one.phone)} · ${customerRef(one.id)}`} />
                    <button type="button" onClick={() => setOne(null)} className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium text-brand hover:bg-lavender-100">
                      Change
                    </button>
                  </div>
                ) : (
                  <CustomerSearch customers={customers} picked={new Set()} onPick={setOne} />
                )
              ) : (
                <div className="grid gap-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    {GROUPS.map((g) => (
                      <Choice key={g.value} name="group" on={group === g.value} onPick={() => setGroup(g.value)} icon={g.icon} label={g.label} hint={g.hint} badge={count(members[g.value].length)} />
                    ))}
                  </div>
                  {group === "pick" ? (
                    <div className="grid gap-3 rounded-2xl border border-line p-4">
                      <CustomerSearch customers={customers} picked={picked} onPick={togglePick} multi />
                      {picked.size ? (
                        <ul className="flex flex-wrap gap-2">
                          {members.pick.map((c) => (
                            <li key={c.id} className="flex items-center gap-2 rounded-full bg-lavender-100 py-1 pl-1 pr-2 text-xs text-ink">
                              <Avatar name={nameOf(c)} size={22} />
                              {nameOf(c)}
                              <button type="button" aria-label={`Remove ${nameOf(c)}`} onClick={() => togglePick(c)} className="text-ink-2 hover:text-red">
                                <Icon name="close-circle" className="size-4" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-ink-2">Search above and tick everyone who should get the message.</p>
                      )}
                    </div>
                  ) : null}
                </div>
              )}
              <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-canvas px-4 py-3">
                <input type="checkbox" checked={promotion} onChange={(e) => setPromotion(e.target.checked)} className="mt-0.5 size-4 accent-brand" />
                <span className="grid gap-0.5">
                  <span className="text-sm font-medium text-ink">This is a promotion</span>
                  <span className="text-xs text-ink-2">Offers and marketing go only to customers who agreed to receive them. Leave unticked for service messages about their account or loan.</span>
                </span>
              </label>
            </Step>

            <Step n={3} title="Message">
              {channel === "push" ? (
                <label className="grid gap-2">
                  <span className="flex justify-between text-sm font-medium text-ink">
                    Title
                    <span className="text-xs font-normal tabular-nums text-ink-2">
                      {head.length}/{TITLE_MAX}
                    </span>
                  </span>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value.slice(0, TITLE_MAX))}
                    placeholder="e.g. Your loan is ready"
                    className="h-12 rounded-xl border border-line bg-surface px-4 text-sm text-ink outline-none placeholder:text-ink-2 focus:border-brand"
                  />
                </label>
              ) : null}
              <label className="grid gap-2">
                <span className="flex justify-between text-sm font-medium text-ink">
                  Message
                  <span className="text-xs font-normal tabular-nums text-ink-2">
                    {body.length}/{max}
                    {channel === "sms" ? ` · ${smsCount(body.length)} SMS each` : ""}
                  </span>
                </span>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value.slice(0, max))}
                  rows={5}
                  placeholder="Write the message…"
                  className="resize-none rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink outline-none placeholder:text-ink-2 focus:border-brand"
                />
              </label>
            </Step>

            <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#f5f4ff] px-5 py-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-brand">
                <Icon name="send" className="size-5" />
              </span>
              <div className="min-w-[180px] flex-1">
                <p className="text-sm font-semibold text-ink">
                  {recipients.length === 0 ? "No one selected yet" : recipients.length === 1 ? `To ${nameOf(recipients[0])}` : `To ${recipients.length.toLocaleString("en-GB")} customers`}
                </p>
                <p className="text-xs text-ink-2">
                  {tooMany
                    ? `Send to at most ${MAX_RECIPIENTS} at a time.`
                    : channel === "sms"
                      ? `${(recipients.length * smsCount(body.length)).toLocaleString("en-GB")} SMS in total`
                      : "Only people with the app and notifications on get it"}
                </p>
              </div>
              <Button variant="outline" disabled={!text && !title && !one && picked.size === 0 && !promotion} onClick={reset}>
                Clear
              </Button>
              <Button disabled={!ready} onClick={() => void send()} className="disabled:bg-lavender-300 disabled:opacity-100">
                <Icon name="send" className="size-4" />
                {busy ? "Sending…" : channel === "sms" ? "Send SMS" : "Send notification"}
              </Button>
            </div>
          </Card>

          <Card className="grid gap-4 p-6 xl:sticky xl:top-[120px]" label="Preview">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">Preview</h2>
              <span className="text-xs text-ink-2">{channel === "sms" ? "SMS" : "Lock screen"}</span>
            </div>
            <PhonePreview channel={channel} title={head} body={body} />
          </Card>
        </div>
      ) : (
        <Card className="p-6 text-sm text-ink-2">Only admins can send messages. You can see what was sent.</Card>
      )}

      <DataTable
        label="Sent messages"
        noun={["message", "messages"]}
        tabs={
          <Tabs
            label="Message type"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "all", label: "All messages" },
              { value: "push", label: "Push" },
              { value: "sms", label: "SMS" },
            ]}
          />
        }
        columns={columns}
        rows={(history ?? []).filter((m) => tab === "all" || m.channel === tab)}
        rowKey={(m) => `${m.borrower_id}-${m.channel}-${m.sent_at}`}
        loading={history === null && !error}
        error={error}
        onRetry={() => void refresh()}
        search={{ placeholder: "Search customer or message…", text: (m) => `${byId.get(m.borrower_id)?.full_name ?? ""} ${m.detail}` }}
        dates={{ title: "Sent", get: (m) => m.sent_at }}
        empty={{ icon: "send", title: "No messages yet", description: "Push notifications and SMS you send appear here." }}
      />
    </div>
  );
}
