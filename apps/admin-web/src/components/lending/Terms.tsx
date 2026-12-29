import { Icon, type IconName } from "@/components/ui/Icon";
import { PageHeading } from "@/components/ui/kit";

/**
 * Loan terms are fixed by the backend (ADR 0032): every level borrows for 1 to 4 weeks with one
 * payment a week. There is no API to change them, so this page shows them without edit buttons.
 */
const MIN_WEEKS = 1;
const MAX_WEEKS = 4;

function Section({ icon, title, description, children }: { icon: IconName; title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="lw-rise rounded-3xl bg-surface p-5 sm:p-7">
      <div className="flex items-start gap-4 border-b border-[#e7e5ed] pb-5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-lavender-100">
          <Icon name={icon} className="text-ink" />
        </span>
        <div>
          <h2 className="text-xl font-semibold text-ink">{title}</h2>
          <p className="mt-1.5 text-sm text-ink-2">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

const weeks = (n: number) => (n === 1 ? "week" : "weeks");

/** Figma "LendWise / Loan terms". */
export function Terms() {
  return (
    <>
      <PageHeading title="Loan terms" description="Set borrowing periods and repayment intervals." />
      <div className="grid gap-8">
        <Section icon="calendar" title="Loan duration" description="Set how long a customer is allowed to borrow.">
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-sm text-ink">Minimum duration</p>
              <p className="mt-3 flex items-baseline gap-3">
                <span className="text-[36px] font-semibold text-ink">{MIN_WEEKS}</span>
                <span className="text-base text-ink-2">{weeks(MIN_WEEKS)}</span>
              </p>
            </div>
            <div>
              <p className="text-sm text-ink">Maximum duration</p>
              <p className="mt-3 flex items-baseline gap-3">
                <span className="text-[36px] font-semibold text-ink">{MAX_WEEKS}</span>
                <span className="text-base text-ink-2">{weeks(MAX_WEEKS)}</span>
              </p>
            </div>
          </div>
          <div className="relative mt-6 h-5" role="img" aria-label={`Allowed borrowing period: ${MIN_WEEKS} to ${MAX_WEEKS} weeks`}>
            <span className="absolute inset-x-2 top-1/2 h-1 -translate-y-1/2 rounded-full bg-brand" />
            <span className="absolute left-0 top-0 size-5 rounded-full border-[3px] border-brand bg-white" />
            <span className="absolute right-0 top-0 size-5 rounded-full border-[3px] border-brand bg-white" />
          </div>
          <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs">
            <span className="text-ink">
              {MIN_WEEKS} {weeks(MIN_WEEKS)}
            </span>
            <span className="text-ink-2">Allowed borrowing period</span>
            <span className="text-ink">
              {MAX_WEEKS} {weeks(MAX_WEEKS)}
            </span>
          </div>
        </Section>
        <Section icon="money-time" title="Repayment schedule" description="Set when loan instalments become due.">
          <div className="mt-6 grid gap-6 md:grid-cols-[1fr_2fr]">
            <div>
              <p className="text-xs text-ink-2">Repayment frequency</p>
              <p className="mt-3 text-2xl font-semibold text-ink">Every 7 days</p>
            </div>
            <div>
              <p className="text-base font-medium text-ink">Automatic collection</p>
              <p className="mt-2 text-xs text-ink-2">The system attempts to collect each due instalment using an authorized payment method.</p>
            </div>
          </div>
        </Section>
        <p className="text-xs text-ink-2">These terms are set by the lending policy and apply to every borrowing level.</p>
      </div>
    </>
  );
}
