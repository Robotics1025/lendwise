"use client";

import { CircleCheck, CircleX, Hourglass, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { StatCard } from "@/components/app/StatCard";
import { loansHref, type LoansTab } from "@/lib/loans";
import { canReadCustomers, isOverdue, type LoanFilter, type LoanView, type PaymentKind } from "@/lib/servicing";
import { listLoans } from "@/lib/servicing-api";

import { useMe } from "../shell/MeContext";
import { FETCH_LIMIT, LoanTable, type Load } from "./LoanTable";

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

  const counts = (
    <section aria-labelledby="loan-book-heading" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <h2 id="loan-book-heading" className="sr-only">
        Loan book at a glance
      </h2>
      <StatCard
        label="Money not sent"
        icon={CircleX}
        value={failed ?? shown(notSent)}
        tone={notSent ? "attention" : "default"}
        hint={notSent ? "The provider refused or failed. Operations can send it again." : (hint ?? "Every loan's money went out.")}
      />
      <StatCard label="Money being sent" icon={Hourglass} value={failed ?? shown(count((l) => l.status === "awaiting_payout"))} hint={hint ?? "Waiting for the provider"} />
      <StatCard label="Repaying" icon={CircleCheck} value={failed ?? shown(count((l) => l.status === "active"))} hint={hint ?? "Loans with money still owed"} />
      <StatCard label="Late" icon={TriangleAlert} value={failed ?? shown(late)} tone={late ? "attention" : "default"} hint={late ? "Behind on a payment" : (hint ?? "Nobody is late")} />
    </section>
  );

  return (
    <div className="grid gap-6">
      {counts}
      <LoanTable all={all} onRetryAll={() => void fetchAll()} status={status} onStatus={go} canOpenCustomers={canOpenCustomers} />
    </div>
  );
}
