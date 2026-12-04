"use client";

import { CircleCheck, CircleX, Hourglass, TriangleAlert, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { loansHref, type LoansTab } from "@/lib/loans";
import { canReadCustomers, isOverdue, type LoanFilter, type LoanView, type PaymentKind } from "@/lib/servicing";
import { listLoans } from "@/lib/servicing-api";
import { cn } from "@/lib/utils";

import { useMe } from "../shell/MeContext";
import { FETCH_LIMIT, LoanTable, type Load } from "./LoanTable";
import { MoneyWeekCard, weekOf } from "./MoneyWeek";

export interface LoansViewState {
  tab: LoansTab;
  status: LoanFilter;
  kind: PaymentKind | "";
}

/** Old links still work: ?tab=late opens the list filtered to late loans; ?tab=payments the whole list. */
function statusFrom(view: LoansViewState): LoanFilter {
  return view.tab === "late" ? "overdue" : view.tab === "payments" ? "all" : view.status;
}

/**
 * /loans: one list. Four counts from the loan book on top, then every loan with a Status
 * dropdown (Late is one of its choices). A loan opens in a side drawer with its payments and
 * actions; the status lives in the address (`?status=overdue`).
 */
export function LoansView({ initial }: { initial: LoansViewState }) {
  const me = useMe();
  const router = useRouter();
  const canOpenCustomers = canReadCustomers(me.roles);

  // The address can change under us (a link to /loans?status=overdue from Home): follow it.
  const [status, setStatus] = useState(() => statusFrom(initial));
  const [seen, setSeen] = useState(initial);
  if (seen.tab !== initial.tab || seen.status !== initial.status || seen.kind !== initial.kind) {
    setSeen(initial);
    setStatus(statusFrom(initial));
  }
  function go(next: LoanFilter) {
    setStatus(next);
    router.replace(loansHref({ tab: "all", status: next }), { scroll: false });
  }

  const [all, setAll] = useState<Load<LoanView[]>>({ kind: "loading" });
  const fetchAll = useCallback(async () => {
    setAll({ kind: "loading" });
    const result = await listLoans({ limit: FETCH_LIMIT });
    setAll(result.ok ? { kind: "loaded", items: result.data } : { kind: "error", error: result });
  }, []);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const items = all.kind === "loaded" ? all.items : null;
  const count = (pick: (l: LoanView) => boolean) => (items ? items.filter(pick).length : null);
  const capped = items !== null && items.length >= FETCH_LIMIT;
  const shown = (n: number | null) => (n === null ? null : capped ? `${n}+` : String(n));
  const notSent = count((l) => l.status === "payout_failed");
  const late = count(isOverdue);
  const hint = capped ? `Of the newest ${FETCH_LIMIT} loans` : undefined;
  const failed = all.kind === "error" ? "Not available" : null;

  const [now] = useState(() => new Date());
  const lent = useMemo(() => (items ? weekOf(items, "payout", now) : null), [items, now]);
  const repaid = useMemo(() => (items ? weekOf(items, "repayment", now) : null), [items, now]);

  const glance: { key: LoanFilter; label: string; value: string | null; note: string; icon: LucideIcon; alert?: boolean }[] = [
    { key: "payout_failed", label: "Money not sent", icon: CircleX, value: failed ?? shown(notSent), alert: !!notSent, note: notSent ? "Send it again" : "All went out" },
    { key: "awaiting_payout", label: "Money being sent", icon: Hourglass, value: failed ?? shown(count((l) => l.status === "awaiting_payout")), note: "With the provider" },
    { key: "active", label: "Repaying", icon: CircleCheck, value: failed ?? shown(count((l) => l.status === "active")), note: "Money still owed" },
    { key: "overdue", label: "Late", icon: TriangleAlert, value: failed ?? shown(late), alert: !!late, note: late ? "Behind on a payment" : "Nobody is late" },
  ];

  const counts = (
    <section aria-labelledby="loan-book-heading" className="rounded-xl border border-border bg-card">
      <h2 id="loan-book-heading" className="sr-only">
        Loan book at a glance
      </h2>
      <ul className="grid divide-border sm:grid-cols-2 sm:divide-x xl:grid-cols-4 [&>li:nth-child(n+3)]:border-t sm:[&>li:nth-child(n+3)]:border-t xl:[&>li:nth-child(n+3)]:border-t-0">
        {glance.map((g) => {
          const Icon = g.icon;
          const on = status === g.key;
          return (
            <li key={g.key} data-slot="stat-card" className="grid">
              <div className={cn("flex items-center gap-4 px-5 py-4", on && "bg-accent/60")}>
                <span aria-hidden="true" className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", g.alert ? "bg-status-danger-bg text-status-danger" : "bg-accent text-primary")}>
                  <Icon className="size-5" />
                </span>
                <div className="grid min-w-0 flex-1">
                  <h3 className="text-[13px] font-medium text-muted-foreground">{g.label}</h3>
                  {g.value === null ? (
                    <Skeleton className="my-1 h-7 w-10" />
                  ) : (
                    <span className={cn("text-2xl font-semibold tabular-nums tracking-tight", g.alert ? "text-status-danger" : "text-foreground")}>{g.value}</span>
                  )}
                  <span className="truncate text-xs text-muted-foreground">{hint && !g.alert ? hint : g.note}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="grid gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <MoneyWeekCard title="Lent out" week={lent} tone="primary" />
        <MoneyWeekCard title="Repaid" week={repaid} tone="success" />
      </div>
      {counts}
      <LoanTable all={all} onRetryAll={() => void fetchAll()} status={status} onStatus={go} canOpenCustomers={canOpenCustomers} />
    </div>
  );
}
