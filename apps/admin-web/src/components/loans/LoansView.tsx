"use client";

import { CircleCheck, CircleX, Hourglass, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { StatCard } from "@/components/app/StatCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isOneOf } from "@/lib/views";
import { LOANS_TAB_LABELS, LOANS_TABS, loansHref, type LoansTab } from "@/lib/loans";
import { canReadCustomers, canReconcile, isOverdue, type LoanFilter, type LoanView, type PaymentKind } from "@/lib/servicing";
import { listLoans } from "@/lib/servicing-api";

import { useMe } from "../shell/MeContext";
import { LatePayerTable } from "./LatePayerTable";
import { FETCH_LIMIT, LoanTable, type Load } from "./LoanTable";
import { PaymentTable } from "./PaymentTable";

export interface LoansViewState {
  tab: LoansTab;
  status: LoanFilter;
  kind: PaymentKind | "";
}

/**
 * /loans: four counts from the loan book, then All loans, Payments and Late payers as tabs. The
 * tab and its main filter live in the address (`?tab=payments&kind=payout`), so a link or the
 * back button opens the same view; old /payments and /collections links redirect here.
 */
export function LoansView({ initial }: { initial: LoansViewState }) {
  const me = useMe();
  const router = useRouter();
  const canOpenCustomers = canReadCustomers(me.roles);
  const mayReconcile = canReconcile(me.roles);

  // The address can change under us (a link to /loans?tab=late from the cards): follow it.
  const [view, setView] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen.tab !== initial.tab || seen.status !== initial.status || seen.kind !== initial.kind) {
    setSeen(initial);
    setView(initial);
  }
  function go(next: LoansViewState) {
    setView(next);
    router.replace(loansHref(next), { scroll: false });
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

  return (
    <>
      <PageHeader title="Loans" description="Every loan after the customer accepts the offer: the money sent, what comes back, and who is late." />

      <section aria-labelledby="loan-book-heading" className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <h2 id="loan-book-heading" className="sr-only">
          Loan book at a glance
        </h2>
        <StatCard
          label="Money not sent"
          icon={CircleX}
          value={all.kind === "error" ? "Not available" : shown(notSent)}
          tone={notSent ? "attention" : "default"}
          hint={notSent ? "The provider refused or failed. Operations can send it again." : (hint ?? "Every loan's money went out.")}
          action={notSent ? { href: loansHref({ tab: "all", status: "payout_failed" }), label: "See them" } : undefined}
        />
        <StatCard label="Money being sent" icon={Hourglass} value={all.kind === "error" ? "Not available" : shown(count((l) => l.status === "awaiting_payout"))} hint={hint ?? "Waiting for the provider"} />
        <StatCard label="Repaying" icon={CircleCheck} value={all.kind === "error" ? "Not available" : shown(count((l) => l.status === "active"))} hint={hint ?? "Loans with money still owed"} />
        <StatCard
          label="Late"
          icon={TriangleAlert}
          value={all.kind === "error" ? "Not available" : shown(late)}
          tone={late ? "attention" : "default"}
          hint={late ? "Behind on a payment" : (hint ?? "Nobody is late")}
          action={late ? { href: loansHref({ tab: "late" }), label: "See late payers" } : undefined}
        />
      </section>

      <Tabs value={view.tab} onValueChange={(t) => isOneOf(LOANS_TABS, t) && go({ ...view, tab: t })} className="gap-6">
        <TabsList aria-label="Loan lists" className="max-w-full justify-start overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
          {LOANS_TABS.map((t) => (
            <TabsTrigger key={t} value={t} className="px-3">
              {LOANS_TAB_LABELS[t]}
              {t === "late" && late ? <span className="ml-1 rounded-full bg-status-danger-bg px-1.5 text-xs tabular-nums text-status-danger">{shown(late)}</span> : null}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="all">
          <LoanTable all={all} onRetryAll={() => void fetchAll()} status={view.status} onStatus={(status) => go({ ...view, status })} canOpenCustomers={canOpenCustomers} />
        </TabsContent>
        <TabsContent value="payments">
          <PaymentTable kind={view.kind} onKind={(kind) => go({ ...view, kind })} canOpenCustomers={canOpenCustomers} mayReconcile={mayReconcile} />
        </TabsContent>
        <TabsContent value="late">
          <LatePayerTable canOpenCustomers={canOpenCustomers} />
        </TabsContent>
      </Tabs>
    </>
  );
}
