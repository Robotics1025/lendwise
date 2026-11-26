"use client";

import { Gauge, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { DetailCard } from "@/components/app/DetailLayout";
import { StatusBadge, type StatusTone } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getCreditCheck, runCreditCheck, type ApiFailure, type BureauScore, type CreditCheckResponse } from "@/lib/client-api";
import { formatDateTime } from "@/lib/format";
import { newIdempotencyKey } from "@/lib/idempotency";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; data: CreditCheckResponse };

const SOURCE: Record<string, string> = { CRB: "Credit bureau", MNO: "Mobile money" };

/** Plain words for GnuGrid's ratings, with a tone for the badge. */
function tone(rating: string | null): StatusTone {
  const r = (rating ?? "").toLowerCase();
  if (r.includes("excellent") || r.includes("very good") || r === "good") return "success";
  if (r.includes("fair") || r.includes("average")) return "warning";
  if (r.includes("poor") || r.includes("bad")) return "danger";
  return "neutral";
}

function ScoreRow({ s }: { s: BureauScore }) {
  const label = SOURCE[s.source] ?? s.source;
  if (s.score === null) {
    return (
      <li className="flex items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-3 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-right text-muted-foreground">{s.no_file ? "No record of this person" : (s.note ?? "No score")}</span>
      </li>
    );
  }
  const pd = s.default_probability_percent !== null ? Number(s.default_probability_percent) : null;
  return (
    <li className="grid gap-1.5 rounded-xl border border-border px-3.5 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        {s.rating ? <StatusBadge tone={tone(s.rating)} label={s.rating} /> : null}
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold tracking-tight text-foreground tabular-nums">{Number(s.score).toLocaleString("en-US")}</span>
        {s.band ? <span className="text-sm font-semibold text-muted-foreground">{s.band}</span> : null}
      </div>
      {pd !== null ? <p className="text-xs text-muted-foreground">{pd.toLocaleString("en-US", { maximumFractionDigits: 1 })}% chance of not repaying</p> : null}
    </li>
  );
}

/**
 * The credit bureau's answer for this application (ADR 0030): checked automatically when the
 * request came in. It informs the decision; it does not make it. Deciders can ask again.
 */
export function CreditScoreCard({ applicationId, canRecheck }: { applicationId: string; canRecheck: boolean }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [busy, setBusy] = useState(false);

  const fetchCheck = useCallback(async () => {
    const r = await getCreditCheck(applicationId);
    setLoad(r.ok ? { kind: "loaded", data: r.data } : { kind: "error", error: r });
  }, [applicationId]);

  useEffect(() => {
    void fetchCheck();
  }, [fetchCheck]);

  async function recheck() {
    setBusy(true);
    const r = await runCreditCheck(applicationId, newIdempotencyKey("credit-check"));
    setBusy(false);
    if (r.ok) setLoad({ kind: "loaded", data: r.data });
    else setLoad({ kind: "error", error: r });
  }

  if (load.kind === "loading") {
    return (
      <DetailCard title="Credit score">
        <div role="status" className="grid gap-2">
          <span className="sr-only">Loading the credit score…</span>
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      </DetailCard>
    );
  }
  if (load.kind === "loaded" && !load.data.enabled && !load.data.check) return null;

  const check = load.kind === "loaded" ? load.data.check : null;
  const again = canRecheck ? (
    <Button variant="outline" size="sm" className="bg-card" disabled={busy} onClick={() => void recheck()}>
      <RefreshCw aria-hidden="true" className={busy ? "animate-spin" : undefined} />
      {busy ? "Checking…" : "Check again"}
    </Button>
  ) : undefined;

  return (
    <DetailCard title="Credit score" description={check ? `Checked ${formatDateTime(check.checked_at)}` : undefined} action={again}>
      {load.kind === "error" ? (
        <p className="text-sm text-muted-foreground">Couldn&apos;t load the credit score. {load.error.message}</p>
      ) : !check ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Gauge aria-hidden="true" className="size-4" />
          Being checked. It appears here in a moment.
        </p>
      ) : check.status === "unavailable" ? (
        <p className="text-sm text-muted-foreground">The credit bureau didn&apos;t answer. It is tried again automatically.</p>
      ) : (
        <div className="grid gap-3">
          {check.status === "no_file" ? <p className="text-sm text-muted-foreground">The credit bureau has no record of this person. They may be borrowing for the first time.</p> : null}
          <ul className="grid gap-2">
            {check.scores.map((s) => (
              <ScoreRow key={s.source} s={s} />
            ))}
          </ul>
          {check.open_loans !== null || check.worst_days_in_arrears !== null ? (
            <p className="text-xs text-muted-foreground">
              {check.open_loans !== null ? `${check.open_loans} open loan${check.open_loans === 1 ? "" : "s"} elsewhere` : null}
              {check.open_loans !== null && check.worst_days_in_arrears !== null ? " · " : null}
              {check.worst_days_in_arrears !== null ? `worst arrears now ${check.worst_days_in_arrears} days` : null}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">For information. The decision is still yours.</p>
        </div>
      )}
    </DetailCard>
  );
}
