"use client";

import type { Customer } from "@lendwise/api-types";
import { ArrowRight, IdCard, MapPin, MessageSquare, Phone } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ErrorState } from "@/components/app/ErrorState";
import { dialable, PaidBar, QuickFigure, QuickFigures, QuickFooter, QuickHeader, QuickRows, QuickSection, shareOf } from "@/components/app/QuickView";
import { StatusBadge } from "@/components/app/StatusBadge";
import { useMe } from "@/components/shell/MeContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getBorrowerLimit, type ApiFailure } from "@/lib/client-api";
import { formatDay, money } from "@/lib/format";
import { can } from "@/lib/roles";
import { canReadLoans, daysLabel, shortId, type LoanView } from "@/lib/servicing";
import { getCustomer, listLoans } from "@/lib/servicing-api";
import { ago } from "@/lib/support";

import { limitSummary, type LimitLoad } from "../borrower-limit/BorrowerLimitPanel";
import { PersonAvatar } from "../requests/parts";
import { customerTimeline } from "./CustomerProfile";

type Load<T> = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; data: T } | { kind: "hidden" };

const OPEN_LOAN = new Set(["active", "awaiting_payout", "payout_failed"]);

/**
 * The customer side panel (Figma "Quick view · Customer"): photo, name and pills, Call and SMS,
 * four figures, contact, the current loan and the last three things that happened. Everything
 * else (applications, payment methods, limit changes, data requests) is on the full profile.
 */
export function CustomerQuickView({ customerId, onOpenLoan }: { customerId: string; onOpenLoan?: (loanId: string) => void }) {
  const me = useMe();
  const showLoans = canReadLoans(me.roles);
  const showLimit = can(me.roles, "borrowerLimits");
  const [load, setLoad] = useState<Load<Customer>>({ kind: "loading" });
  const [loans, setLoans] = useState<Load<LoanView[]>>(showLoans ? { kind: "loading" } : { kind: "hidden" });
  const [limit, setLimit] = useState<LimitLoad>({ kind: "loading" });
  const [now] = useState(() => new Date());

  const fetchAll = useCallback(async () => {
    setLoad({ kind: "loading" });
    const r = await getCustomer(customerId);
    setLoad(r.ok ? { kind: "loaded", data: r.data } : { kind: "error", error: r });
    if (!r.ok) return;
    if (showLoans) void listLoans({ borrowerId: customerId, limit: 50 }).then((l) => setLoans(l.ok ? { kind: "loaded", data: l.data } : { kind: "error", error: l }));
    if (showLimit)
      void getBorrowerLimit(customerId).then((l) =>
        setLimit(l.ok ? { kind: "loaded", limit: l.data } : l.status === 404 ? { kind: "empty" } : l.code === "limit_policy_missing" ? { kind: "not_set_up" } : { kind: "error", error: l }),
      );
  }, [customerId, showLoans, showLimit]);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  if (load.kind === "loading" || load.kind === "hidden") {
    return (
      <>
        <QuickHeader label="Customer" />
        <div role="status" className="grid justify-items-center gap-3 p-6">
          <span className="sr-only">Loading the customer</span>
          <Skeleton className="size-16 rounded-full" />
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-4 h-40 w-full rounded-xl" />
        </div>
      </>
    );
  }
  if (load.kind === "error") {
    return (
      <>
        <QuickHeader label="Customer" />
        <div className="p-5">
          <ErrorState error={load.error} onRetry={() => void fetchAll()} title="Couldn't load this customer" />
        </div>
      </>
    );
  }

  const c = load.data;
  const name = c.full_name ?? "Name not given yet";
  const list = loans.kind === "loaded" ? loans.data : [];
  const current = list.find((l) => OPEN_LOAN.has(l.status)) ?? null;
  const late = current !== null && current.days_overdue > 0;
  const phone = c.mobile_money_number ?? c.sign_in_phone;
  const canDial = dialable(phone);
  const activity = customerTimeline(c, list, [], limit).slice(0, 3);
  const loansWaiting = loans.kind === "loading";

  return (
    <div className="flex min-h-full flex-col">
      <QuickHeader label="Customer" />
      <div className="grid justify-items-center gap-2 bg-gradient-to-b from-accent/60 to-card px-5 pt-5 pb-4 text-center">
        <PersonAvatar name={c.full_name} size="xl" accountId={c.id} avatarVersion={c.avatar_version} className="size-16 ring-4 ring-card" />
        <h2 className="text-xl font-bold tracking-tight text-foreground">{name}</h2>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono">#{shortId(c.id)}</span> · joined {formatDay(c.created_at)}
        </p>
        <span className="flex flex-wrap justify-center gap-2">
          <StatusBadge kind="identity" status={c.identity.status} />
          {late && current ? <StatusBadge tone="danger" label={`${daysLabel(current.days_overdue)} late`} /> : null}
          {!c.active ? <StatusBadge tone="neutral" label="Account off" /> : null}
        </span>
        {canDial ? (
          <span className="mt-1 flex gap-2">
            <Button asChild size="sm" className="rounded-xl">
              <a href={`tel:${phone.replace(/\s+/g, "")}`}>
                <Phone aria-hidden="true" />
                Call <span className="sr-only">{name}</span>
              </a>
            </Button>
            <Button asChild size="sm" variant="outline" className="rounded-xl bg-card">
              <a href={`sms:${phone.replace(/\s+/g, "")}`}>
                <MessageSquare aria-hidden="true" />
                SMS <span className="sr-only">{name}</span>
              </a>
            </Button>
          </span>
        ) : null}
      </div>

      <QuickSection>
        <h3 className="sr-only">Figures</h3>
        <QuickFigures>
          <QuickFigure
            label="Owes now"
            value={!showLoans ? "—" : loansWaiting ? <Skeleton className="h-6 w-24" /> : current ? money(current.balance) : "Nothing"}
            hint={current ? `Loan ${shortId(current.id)}` : "No open loan"}
          />
          <QuickFigure label="Borrowing limit" value={showLimit ? (limitSummary(limit) ?? <Skeleton className="h-6 w-24" />) : "—"} />
          <QuickFigure
            label="Loans"
            value={!showLoans ? "—" : loansWaiting ? <Skeleton className="h-6 w-16" /> : `${list.length} in total`}
            hint={showLoans ? `${list.filter((l) => l.status === "repaid").length} paid off` : undefined}
          />
          <QuickFigure
            label="Late"
            value={late && current ? daysLabel(current.days_overdue) : "Not late"}
            hint={late && current ? `${money(current.amount_overdue)} behind` : "Every payment on time"}
            danger={late}
          />
        </QuickFigures>
      </QuickSection>

      <QuickSection title="Contact">
        <QuickRows
          rows={[
            { icon: <Phone />, label: "Phone", value: phone ?? "—" },
            { icon: <IdCard />, label: "NIN", value: c.identity.nin_masked ?? "—" },
            { icon: <MapPin />, label: "District", value: c.profile?.district ?? "—" },
          ]}
        />
      </QuickSection>

      {current ? (
        <QuickSection title="Current loan">
          <QuickRows
            rows={[
              { label: "Loan", value: `${shortId(current.id)} · ${money(current.principal)}` },
              { label: "Paid", value: `${money(current.paid)} of ${money(current.total_repayable)}` },
            ]}
          />
          <PaidBar share={shareOf(current.paid, current.total_repayable)} danger={late} />
          {onOpenLoan ? (
            <button
              type="button"
              onClick={() => onOpenLoan(current.id)}
              className="inline-flex items-center gap-1.5 justify-self-start rounded-md text-sm font-semibold text-brand-deep hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring dark:text-primary"
            >
              Open this loan
              <ArrowRight aria-hidden="true" className="size-4" />
            </button>
          ) : null}
        </QuickSection>
      ) : null}

      {activity.length ? (
        <QuickSection title="Recent activity">
          <ul className="grid gap-2.5">
            {activity.map((a) => (
              <li key={a.id} className="flex items-center gap-2.5 text-sm">
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
                <span className="flex-1 text-foreground">{a.title}</span>
                <time dateTime={a.at} className="text-xs text-muted-foreground">
                  {ago(a.at, now)}
                </time>
              </li>
            ))}
          </ul>
        </QuickSection>
      ) : null}

      <QuickFooter>
        <Button asChild variant="outline" className="h-11 rounded-xl bg-card">
          <Link href={`/customers/${encodeURIComponent(c.id)}`}>
            Open full profile
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </QuickFooter>
    </div>
  );
}
