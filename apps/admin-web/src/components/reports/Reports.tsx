"use client";

import type { LoanStatus, Portfolio, PortfolioFigures } from "@lendwise/api-types";
import { CircleCheck, Clock, Download, TrendingUp, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { BarChart, type Bar } from "@/components/app/BarChart";
import { EmptyState } from "@/components/app/EmptyState";
import { ErrorState } from "@/components/app/ErrorState";
import { HeroCard } from "@/components/app/HeroCard";
import { PageHeader } from "@/components/app/PageHeader";
import { StatCard } from "@/components/app/StatCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime } from "@/lib/format";
import { loansHref } from "@/lib/loans";
import { downloadLateLoans } from "@/lib/late-report";
import { getPortfolio, moneyIn, primaryFigures } from "@/lib/portfolio";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; data: Portfolio };

const STATUS_WORDS: Record<LoanStatus, string> = { awaiting_payout: "Money being sent", payout_failed: "Money not sent", active: "Repaying", repaid: "Paid off" };
const STATUS_ORDER: LoanStatus[] = ["awaiting_payout", "payout_failed", "active", "repaid"];
const BUCKET_WORDS = { "1-7": "1–7 days", "8-30": "8–30 days", "31+": "31+ days" } as const;

/** Late money by how late, one bar per bucket. Bar length is display only; the label is exact. */
export function lateBars(figures: PortfolioFigures): Bar[] {
  return (["1-7", "8-30", "31+"] as const).map((bucket) => {
    const b = figures.buckets.find((x) => x.bucket === bucket);
    const count = b?.count ?? 0;
    const n = Number(b?.amount ?? 0);
    return { label: BUCKET_WORDS[bucket], value: Number.isFinite(n) ? n : 0, display: `${moneyIn(b?.amount ?? "0", figures.currency)}, ${count} loan${count === 1 ? "" : "s"}` };
  });
}

export function statusBars(portfolio: Portfolio): Bar[] {
  return STATUS_ORDER.map((s) => {
    const n = portfolio.loans_by_status?.[s] ?? 0;
    return { label: STATUS_WORDS[s], value: n, display: String(n) };
  });
}

/**
 * Settings › Reports: the loan book for one currency. One deep-green card for what was lent, four
 * figures beside it, then late money by how late and loans by status.
 */
export function Reports() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [currency, setCurrency] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadProblem, setDownloadProblem] = useState<string | null>(null);

  const fetchBook = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await getPortfolio();
    setLoad(result.ok ? { kind: "loaded", data: result.data } : { kind: "error", error: result });
  }, []);
  useEffect(() => {
    void fetchBook();
  }, [fetchBook]);

  const book = load.kind === "loaded" ? load.data : null;
  const figures = book ? (book.currencies.find((c) => c.currency === currency) ?? primaryFigures(book)) : null;
  const fmt = (amount: string) => (figures ? moneyIn(amount, figures.currency) : null);
  const active = book?.loans_by_status?.active ?? 0;

  return (
    <>
      <PageHeader
        title="Reports"
        description={
          book ? (
            <>
              The loan book: money lent, what is still owed, what came back and what is late. As of <time dateTime={book.as_of}>{formatDateTime(book.as_of)}</time>.
            </>
          ) : (
            "The loan book: money lent, what is still owed, what came back and what is late."
          )
        }
        actions={
          book ? (
            <span className="flex flex-wrap items-center gap-2">
              {book.currencies.length > 1 ? (
                <div role="group" aria-label="Currency" className="inline-flex gap-1 rounded-lg bg-muted p-1">
                  {book.currencies.map((c) => (
                    <Button
                      key={c.currency}
                      size="sm"
                      variant={c.currency === figures?.currency ? "default" : "ghost"}
                      aria-pressed={c.currency === figures?.currency}
                      onClick={() => setCurrency(c.currency)}
                    >
                      {c.currency}
                    </Button>
                  ))}
                </div>
              ) : null}
              {figures && figures.overdue_count > 0 ? (
                <Button
                  variant="outline"
                  className="bg-card"
                  disabled={downloading}
                  onClick={async () => {
                    setDownloading(true);
                    setDownloadProblem(await downloadLateLoans());
                    setDownloading(false);
                  }}
                >
                  <Download aria-hidden="true" />
                  {downloading ? "Preparing…" : "Download late loans"}
                </Button>
              ) : null}
            </span>
          ) : null
        }
      />

      {downloadProblem ? (
        <p role="alert" className="text-sm text-status-danger">
          Couldn&apos;t prepare the download. {downloadProblem}
        </p>
      ) : null}
      {load.kind === "error" ? (
        <ErrorState error={load.error} onRetry={() => void fetchBook()} title="Couldn't load the reports" />
      ) : book && !figures ? (
        <EmptyState icon={TrendingUp} title="No loans have been paid out yet" description="Figures appear after the first loan's money is sent." />
      ) : (
        <div className="grid gap-8">
          <section aria-labelledby="book-heading" className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <h2 id="book-heading" className="sr-only">
              Loan book{figures ? ` in ${figures.currency}` : ""}
            </h2>
            <HeroCard
              label="Lent out"
              value={figures ? fmt(figures.disbursed_total) : null}
              caption="Sent to customers on loans that were paid out"
              footer={
                book
                  ? [
                      { label: "Loans in total", value: String(book.loan_count) },
                      { label: "Repaying now", value: String(active) },
                    ]
                  : undefined
              }
              action={{ href: "/loans", label: "See all loans" }}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <StatCard label="Still owed" icon={Clock} value={figures ? fmt(figures.outstanding_balance) : null} hint="On loans being repaid" />
              <StatCard
                label="Paid back"
                icon={CircleCheck}
                value={figures ? fmt(figures.repaid_total) : null}
                hint="Collected from customers"
                action={{ href: loansHref({ tab: "payments", kind: "repayment" }), label: "See repayments" }}
              />
              <StatCard
                label="Late"
                icon={TriangleAlert}
                value={figures ? fmt(figures.overdue_amount) : null}
                tone={figures && figures.overdue_count > 0 ? "attention" : "default"}
                badge={figures ? { text: `${figures.overdue_count} loan${figures.overdue_count === 1 ? "" : "s"}`, tone: figures.overdue_count > 0 ? "danger" : "success" } : undefined}
                action={figures && figures.overdue_count > 0 ? { href: loansHref({ tab: "late" }), label: "See late payers" } : undefined}
              />
              <StatCard label="Repaying now" icon={TrendingUp} value={book ? String(active) : null} hint={book ? `${book.loan_count} loans in total` : undefined} />
            </div>
          </section>

          {book && figures ? (
            <section aria-label="Charts" className="grid gap-6 xl:grid-cols-2">
              <Card className="gap-4">
                <CardHeader>
                  <CardTitle>
                    <h2 className="text-base font-semibold">Late money by how late</h2>
                  </CardTitle>
                  <CardDescription>{fmt(figures.overdue_amount)} late in all</CardDescription>
                </CardHeader>
                <CardContent>
                  <BarChart
                    caption={`Late ${figures.currency} by how late`}
                    summary={`Late ${figures.currency} by how late: ${lateBars(figures)
                      .map((b) => `${b.label} ${b.display}`)
                      .join("; ")}.`}
                    bars={lateBars(figures)}
                  />
                </CardContent>
              </Card>
              <Card className="gap-4">
                <CardHeader>
                  <CardTitle>
                    <h2 className="text-base font-semibold">Loans by status</h2>
                  </CardTitle>
                  <CardDescription>{book.loan_count} loans in total</CardDescription>
                </CardHeader>
                <CardContent>
                  <BarChart
                    caption="Loans by status"
                    highlight={2}
                    summary={`Loans by status: ${statusBars(book)
                      .map((b) => `${b.label} ${b.display}`)
                      .join("; ")}.`}
                    bars={statusBars(book)}
                  />
                </CardContent>
              </Card>
            </section>
          ) : null}
        </div>
      )}
    </>
  );
}
