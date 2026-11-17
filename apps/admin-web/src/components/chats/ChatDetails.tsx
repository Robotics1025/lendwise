"use client";

import type { Customer, StaffSupportTicketDetail } from "@lendwise/api-types";
import { Banknote, Briefcase, CalendarClock, ChevronDown, Hash, IdCard, MapPin, Phone, Tag, UserRound, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime, formatIsoDate, money } from "@/lib/format";
import { canReadLoans, canReadCustomers, shortId, type LoanView } from "@/lib/servicing";
import { listLoans } from "@/lib/servicing-api";
import { CATEGORY_LABELS } from "@/lib/support";
import { cn } from "@/lib/utils";

import { PersonAvatar } from "../requests/parts";
import { useMe } from "../shell/MeContext";

const OPEN_LOAN = new Set(["active", "awaiting_payout", "payout_failed"]);

/** A dialable number: masked numbers ("**********456") cannot be called. */
const dialable = (phone: string | null | undefined) => (phone && !phone.includes("*") ? phone : null);

type Loans = { kind: "loading" } | { kind: "loaded"; items: LoanView[] } | { kind: "failed" } | { kind: "hidden" };

function Row({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[1rem_6.5rem_minmax(0,1fr)] items-start gap-x-2 py-1.5 text-[13px]">
      <Icon aria-hidden="true" className="mt-0.5 size-4 text-muted-foreground" />
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-foreground">{children}</dd>
    </div>
  );
}

function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border-t border-border px-5 py-4">
      <CollapsibleTrigger asChild>
        <button type="button" className="flex w-full items-center justify-between rounded-md text-sm font-semibold text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring">
          {title}
          <ChevronDown aria-hidden="true" className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-2">{children}</CollapsibleContent>
    </Collapsible>
  );
}

/**
 * The help desk's details pane: who the borrower is (avatar, name, ID status), "View profile" and
 * "Call", then collapsible customer details, recent loan requests and the chat's own facts. Each
 * figure comes from the API; rows the reader's roles cannot fill are left out.
 */
export function ChatDetails({ ticket, customer, onClose, headingId }: { ticket: StaffSupportTicketDetail; customer: Customer | null | undefined; onClose?: () => void; headingId: string }) {
  const me = useMe();
  const readsCustomers = canReadCustomers(me.roles);
  const readsLoans = canReadLoans(me.roles);
  const [loans, setLoans] = useState<Loans>(readsLoans ? { kind: "loading" } : { kind: "hidden" });
  const borrowerId = ticket.borrower_id;

  useEffect(() => {
    if (!readsLoans) return;
    let live = true;
    void listLoans({ borrowerId, limit: 20 }).then((r) => {
      if (live) setLoans(r.ok ? { kind: "loaded", items: r.data } : { kind: "failed" });
    });
    return () => {
      live = false;
    };
  }, [borrowerId, readsLoans]);

  const name = customer?.full_name ?? "Borrower";
  const phone = customer?.sign_in_phone ?? null;
  const call = dialable(phone);
  const list = loans.kind === "loaded" ? loans.items.toSorted((a, b) => b.accepted_at.localeCompare(a.accepted_at)) : [];
  const current = list.find((l) => OPEN_LOAN.has(l.status)) ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border px-5">
        <h2 id={headingId} className="text-base font-semibold text-foreground">
          Details
        </h2>
        {onClose ? (
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close details">
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid justify-items-center gap-1 px-5 pt-6 pb-5 text-center">
          {readsCustomers && customer === undefined ? (
            <>
              <Skeleton className="size-16 rounded-full" />
              <Skeleton className="mt-2 h-5 w-32" />
            </>
          ) : (
            <>
              <PersonAvatar
                name={customer?.full_name ?? null}
                size="xl"
                className="size-16"
                accountId={customer ? customer.id : undefined}
                avatarVersion={customer?.avatar_version}
              />
              <p className="mt-2 text-base font-semibold text-foreground">{name}</p>
              {customer ? <StatusBadge kind="identity" status={customer.identity.status} /> : <p className="font-mono text-xs text-muted-foreground">{borrowerId}</p>}
            </>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {readsCustomers ? (
              <Button asChild variant="outline" size="sm" className="bg-card">
                <Link href={`/customers/${encodeURIComponent(borrowerId)}`}>
                  <UserRound aria-hidden="true" />
                  View profile
                </Link>
              </Button>
            ) : null}
            {call ? (
              <Button asChild variant="outline" size="sm" className="bg-card">
                <a href={`tel:${call}`}>
                  <Phone aria-hidden="true" />
                  Call
                </a>
              </Button>
            ) : readsCustomers ? (
              <Button variant="outline" size="sm" className="bg-card" disabled title="Only operations see full phone numbers">
                <Phone aria-hidden="true" />
                Call
                <span className="sr-only"> (only operations see full phone numbers)</span>
              </Button>
            ) : null}
          </div>
        </div>

        {customer ? (
          <Section title="Customer details">
            <dl>
              {phone ? (
                <Row icon={Phone} label="Phone">
                  <span className="font-mono">{phone}</span>
                </Row>
              ) : null}
              <Row icon={IdCard} label="ID status">
                <StatusBadge kind="identity" status={customer.identity.status} />
              </Row>
              {customer.profile?.district ? (
                <Row icon={MapPin} label="District">
                  {customer.profile.district}
                </Row>
              ) : null}
              {customer.profile?.occupation ? (
                <Row icon={Briefcase} label="Occupation">
                  {customer.profile.occupation}
                </Row>
              ) : null}
              {current ? (
                <>
                  <Row icon={Banknote} label="Loan balance">
                    <span className="tabular-nums">{money(current.balance)}</span>
                  </Row>
                  {current.next_due_date ? (
                    <Row icon={CalendarClock} label="Next due">
                      <span className="tabular-nums">
                        {formatIsoDate(current.next_due_date)}
                        {current.next_due_amount ? `, ${money(current.next_due_amount)}` : ""}
                      </span>
                      {current.days_overdue > 0 ? <span className="block text-xs font-semibold text-destructive">{current.days_overdue} days late</span> : null}
                    </Row>
                  ) : null}
                </>
              ) : null}
            </dl>
          </Section>
        ) : null}

        {loans.kind !== "hidden" ? (
          <Section title="Recent requests">
            {loans.kind === "loading" ? (
              <Skeleton className="h-12 w-full" />
            ) : loans.kind === "failed" ? (
              <p className="text-[13px] text-muted-foreground">Couldn&apos;t load their loans.</p>
            ) : list.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">No loans yet.</p>
            ) : (
              <ul className="grid gap-1">
                {list.slice(0, 3).map((l) => (
                  <li key={l.id}>
                    <Link
                      href={`/loans/${encodeURIComponent(l.id)}`}
                      className="-mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
                    >
                      <span className="grid min-w-0">
                        <span className="truncate text-[13px] font-medium text-foreground tabular-nums">{money(l.principal)}</span>
                        <span className="text-xs text-muted-foreground">Loan {shortId(l.id)}</span>
                      </span>
                      <StatusBadge kind="loan" status={l.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        ) : null}

        <Section title="About this chat" defaultOpen={!customer}>
          <dl>
            <Row icon={Hash} label="Reference">
              <span className="font-mono">{ticket.reference}</span>
            </Row>
            <Row icon={Tag} label="Topic">
              {CATEGORY_LABELS[ticket.category] ?? ticket.category}
            </Row>
            <Row icon={CalendarClock} label="Started">
              {formatDateTime(ticket.created_at)}
            </Row>
          </dl>
        </Section>
      </div>
    </div>
  );
}
