import { CalendarClock, Repeat, WalletCards } from "lucide-react";

import { IconCircle, PageHeading, Panel } from "@/components/lw/kit";

export const metadata = { title: "Loan terms" };

/**
 * Loan terms (Figma "LendWise / Loan terms"): how long customers borrow and when instalments
 * fall due. Every loan runs 1 to 4 weeks with one payment a week (owner decision, ADR 0032), so
 * the terms are shown here; prices per level are set under Borrowing levels.
 */
export default function LoanTermsPage() {
  return (
    <>
      <PageHeading title="Loan terms" description="Set borrowing periods and repayment intervals." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Loan duration" labelledBy="terms-duration">
          <p className="mb-6 text-sm text-muted-foreground">How long a customer is allowed to borrow.</p>
          <dl className="grid grid-cols-2 gap-4">
            <div className="rounded-xl bg-background p-4">
              <dt className="text-xs text-muted-foreground">Minimum duration</dt>
              <dd className="mt-1 text-2xl font-bold text-foreground">
                1 <span className="text-sm font-medium text-muted-foreground">week</span>
              </dd>
            </div>
            <div className="rounded-xl bg-background p-4">
              <dt className="text-xs text-muted-foreground">Maximum duration</dt>
              <dd className="mt-1 text-2xl font-bold text-foreground">
                4 <span className="text-sm font-medium text-muted-foreground">weeks</span>
              </dd>
            </div>
          </dl>
          <p className="mt-6 flex items-center gap-3 text-sm text-foreground">
            <IconCircle icon={CalendarClock} />
            Allowed borrowing period: 7 to 28 days
          </p>
        </Panel>
        <Panel title="Repayment schedule" labelledBy="terms-schedule">
          <p className="mb-6 text-sm text-muted-foreground">When loan instalments become due.</p>
          <div className="rounded-xl bg-background p-4">
            <p className="text-xs text-muted-foreground">Repayment frequency</p>
            <p className="mt-1 text-2xl font-bold text-foreground">Every 7 days</p>
          </div>
          <ul className="mt-6 grid gap-4 text-sm text-foreground">
            <li className="flex items-center gap-3">
              <IconCircle icon={Repeat} />
              One instalment a week, the same amount each week.
            </li>
            <li className="flex items-center gap-3">
              <IconCircle icon={WalletCards} />
              Automatic collection: the system asks for each missed instalment on the customer&apos;s mobile money.
            </li>
          </ul>
        </Panel>
      </div>
      <p className="mt-6 text-xs text-muted-foreground">These terms apply to every level. Interest, fees and limits are set under Borrowing levels.</p>
    </>
  );
}
