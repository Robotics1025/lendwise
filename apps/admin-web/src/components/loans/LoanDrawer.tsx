"use client";

import { useState } from "react";

import { useMe } from "@/components/shell/MeContext";
import { Drawer } from "@/components/ui/Drawer";
import { Bar, Button, StatusPill } from "@/components/ui/kit";
import { alertDone, working } from "@/lib/alerts";
import { newIdempotencyKey } from "@/lib/idempotency";
import { dayText, fullMoney } from "@/lib/money";
import { canReleasePayouts, payoutAction, shortId, type LoanView } from "@/lib/servicing";
import { releasePayout } from "@/lib/servicing-api";
import { loanPill } from "@/lib/status";

/** A loan opened from a list: who, how much, what is paid and the weekly schedule. */
export function LoanDrawer({ loan, name, onClose, onChange }: { loan: LoanView; name: string; onClose: () => void; onChange: (l: LoanView) => void }) {
  const me = useMe();
  const action = canReleasePayouts(me.roles) ? payoutAction(loan) : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(() => newIdempotencyKey("payout"));
  const total = Number(loan.total_repayable) || 0;
  const share = total > 0 ? (Number(loan.paid) / total) * 100 : 0;

  async function release() {
    setBusy(true);
    setError(null);
    const r = await working("Sending the money…", () => releasePayout(loan.id, key), "send");
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onChange(r.data);
    void alertDone("Payout sent", "The money is on its way to the customer's mobile money.");
  }

  return (
    <Drawer
      title="Loan details"
      subtitle={`Loan LN-${shortId(loan.id).toUpperCase()}`}
      onClose={onClose}
      footer={
        action ? (
          <>
            {error ? (
              <p role="alert" className="mb-2 text-xs text-red">
                {error}
              </p>
            ) : null}
            <Button className="w-full" disabled={busy} onClick={() => void release()}>
              {busy ? "Sending…" : action === "retry" ? "Retry payout" : "Release payout"}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base font-semibold text-ink">{name}</p>
        <StatusPill status={loanPill(loan)} />
      </div>
      <div className="mt-4 rounded-2xl bg-brand px-5 py-6 text-white">
        <p className="text-xs">Balance</p>
        <p className="mt-3 break-words text-2xl font-semibold sm:text-[28px]">{fullMoney(loan.balance, loan.currency)}</p>
        <div className="mt-4 flex justify-between text-xs">
          <span>Repaid</span>
          <span>{Math.round(share)}%</span>
        </div>
        <Bar value={share} label="Share repaid" className="mt-3" fill="bg-white" track="bg-[#8d8aff]" />
        <div className="mt-3 flex justify-between text-[11px]">
          <span>{fullMoney(loan.paid, loan.currency)} paid</span>
          <span>{fullMoney(loan.total_repayable, loan.currency)}</span>
        </div>
      </div>
      <dl className="mt-6 grid gap-4 border-b border-[#e7e5ed] pb-5 text-sm">
        {(
          [
            ["Loan amount", fullMoney(loan.principal, loan.currency)],
            ["Sent to customer", fullMoney(loan.amount_received, loan.currency)],
            ["Next payment", loan.next_due_date ? `${fullMoney(loan.next_due_amount, loan.currency)} · ${dayText(loan.next_due_date)}` : "—"],
            ["Overdue", Number(loan.amount_overdue) > 0 ? `${fullMoney(loan.amount_overdue, loan.currency)} · ${loan.days_overdue} days` : "—"],
            ["Accepted on", dayText(loan.accepted_at)],
          ] as [string, string][]
        ).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-ink-2">{k}</dt>
            <dd className="text-right text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-6 text-base font-semibold text-ink">Weekly payments</h3>
      <ol className="mt-3 grid gap-2">
        {(loan.instalments ?? []).map((i) => (
          <li key={i.number} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2.5 text-sm">
            <span className="text-ink">
              Week {i.number} · {dayText(i.due_date)}
            </span>
            <span className={i.status === "paid" ? "text-green" : i.status === "overdue" ? "text-red" : "text-ink"}>{fullMoney(i.amount, loan.currency)}</span>
          </li>
        ))}
      </ol>
    </Drawer>
  );
}
