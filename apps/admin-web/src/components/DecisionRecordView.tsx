import { formatDateTime, outcomeLabel } from "@/lib/format";
import type { DecisionRecord } from "@/lib/types";

/** Read-only, immutable record of a decision. Deliberately renders no actions. */
export function DecisionRecordView({ decision }: { decision: DecisionRecord }) {
  const tone =
    decision.outcome === "approve"
      ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
      : "border-red-600 bg-red-50 dark:bg-red-950/40";
  return (
    <section aria-labelledby="decision-record-heading" className={`card border-l-4 ${tone}`}>
      <h2 id="decision-record-heading" className="card-title">
        Decision recorded: {outcomeLabel(decision.outcome)}
      </h2>
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
        Decisions are final and cannot be changed from this portal.
      </p>
      <dl className="grid grid-cols-1 gap-y-3 sm:grid-cols-2 sm:gap-x-6">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Decided by</dt>
          <dd className="font-mono">{decision.actor_id}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Decided at</dt>
          <dd>
            <time dateTime={decision.decided_at}>{formatDateTime(decision.decided_at)}</time>
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Reason</dt>
          <dd className="whitespace-pre-wrap break-words">{decision.reason}</dd>
        </div>
      </dl>
    </section>
  );
}
