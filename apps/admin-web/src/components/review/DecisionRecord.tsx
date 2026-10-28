import type { DecisionView, Offer, ReasonCode } from "@lendwise/api-types";

import { formatDateTime, formatDay, money } from "@/lib/format";

import { Icon } from "../Icon";
import { Fields } from "./Fields";

/** Read-only record of a decision (and the offer it issued). Deliberately renders no actions. */
export function DecisionRecord({ decision, offer, codes }: { decision: DecisionView; offer: Offer | null; codes: ReasonCode[] }) {
  const approve = decision.outcome === "approve";
  const label = (code: string) => codes.find((c) => c.code === code)?.label.replace(/_/g, " ");
  return (
    <section aria-labelledby="decision-record-heading" className={`card border-l-4 ${approve ? "border-l-brand-green-text" : "border-l-danger"}`}>
      <h2 id="decision-record-heading" className="card-title flex items-center gap-2">
        <Icon name={approve ? "circle-check" : "circle-x"} size={22} className={approve ? "text-brand-green-text" : "text-danger"} />
        Decision recorded: {approve ? "Approved" : "Rejected"}
      </h2>
      <p className="mb-4 text-sm text-text-muted">Decisions are final and cannot be changed from the console.</p>
      <Fields
        rows={[
          ["Decided by", <span key="a" className="font-mono">{decision.actor_id ?? "—"}</span>],
          ["Decided at", <time key="t" dateTime={decision.decided_at}>{formatDateTime(decision.decided_at)}</time>],
          [
            "Reason codes",
            <ul key="c" className="space-y-0.5">
              {decision.reason_codes.map((c) => (
                <li key={c}>
                  <span className="font-mono font-semibold">{c}</span>
                  {label(c) ? ` · ${label(c)}` : ""}
                </li>
              ))}
            </ul>,
          ],
          ["Internal note", decision.note ? <span key="n" className="whitespace-pre-wrap">{decision.note}</span> : <span key="n" className="text-text-muted">No note</span>],
        ]}
      />
      {offer ? (
        <div className="mt-5 rounded-card bg-surface-raised p-4">
          <h3 className="mb-3 font-semibold">Offer issued</h3>
          <Fields
            rows={[
              ["Total repayable", <span key="t" className="text-lg font-bold tabular-nums">{money(offer.quote.total_repayable)}</span>],
              ["Borrower receives", <span key="r" className="tabular-nums">{money(offer.quote.amount_received)}</span>],
              ["Offer expires", formatDay(offer.expires_at)],
              ["Accepted", offer.accepted_at ? formatDateTime(offer.accepted_at) : "Not yet"],
            ]}
          />
        </div>
      ) : null}
    </section>
  );
}
