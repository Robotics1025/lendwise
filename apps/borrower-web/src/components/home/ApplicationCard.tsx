import Link from "next/link";
import { MoneyText, StatusChip, formatDate, formatRelativeDays } from "@lendwise/ui";
import type { ApplicationView } from "@/lib/api-types";
import { formatTerm } from "@/lib/format";
import { statusLabel } from "@/lib/status";
import { Icon } from "../Icon";
import { ReasonList } from "./ReasonList";
import { StatusStepper } from "./StatusStepper";

const HEADLINE: Record<string, string> = {
  submitted: "We have your application",
  in_review: "We're reviewing your application",
  approved: "Your offer is ready",
  offer_accepted: "You accepted your offer",
  rejected: "We can't offer you a loan this time",
  offer_expired: "Your offer has expired",
};

function lastDueDate(app: ApplicationView): string | null {
  const instalments = app.offer?.quote.instalments ?? [];
  return instalments.length > 0 ? instalments[instalments.length - 1].due_date : null;
}

/** The Home screen's application card. It adapts to the application's state. */
export function ApplicationCard({
  application: app,
  reasons,
  now,
}: {
  application: ApplicationView;
  reasons: string[] | null;
  now: Date;
}) {
  const status = statusLabel(app.status);
  const offerHref = `/applications/${encodeURIComponent(app.id)}/offer`;
  const detailsHref = `/applications/${encodeURIComponent(app.id)}`;
  const offer = app.offer;
  const finalDue = lastDueDate(app);

  return (
    <article aria-labelledby={`app-${app.id}-title`} className="card space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`app-${app.id}-title`} className="text-lg font-semibold sm:text-xl">
            {HEADLINE[app.status] ?? "Your application"}
          </h2>
          <p className="mt-1 text-text-muted">
            <MoneyText amount={app.amount} /> over {formatTerm(app.term, app.term_unit)}
          </p>
        </div>
        <StatusChip tone={status.tone} label={status.label} />
      </div>

      {app.status === "approved" && offer ? (
        <div className="rounded-card bg-mint-wash p-4">
          <p className="eyebrow">Total to repay</p>
          <p className="text-[2rem] font-bold leading-tight tracking-tight">
            <MoneyText amount={offer.quote.total_repayable} />
          </p>
          {finalDue ? (
            <p className="text-sm text-text-muted">
              {offer.quote.instalments.length === 1 ? "One payment due" : "Last payment due"} {formatDate(finalDue)}
            </p>
          ) : null}
          <p className="mt-3 text-sm">
            Open until {formatDate(offer.expires_at)} ({formatRelativeDays(offer.expires_at, now)}). Nothing
            is final until you accept.
          </p>
          <Link href={offerHref} className="btn btn-mint mt-4 w-full sm:w-auto">
            Review your offer
            <Icon name="arrow-right" size={20} />
          </Link>
        </div>
      ) : null}

      {app.status === "rejected" ? <ReasonList reasons={reasons} /> : null}

      {app.status === "offer_accepted" ? (
        <p className="text-text-muted">
          Thank you. Sending money to your mobile money number is coming soon: we will show it here
          the moment it is sent.
        </p>
      ) : null}

      {app.status === "offer_expired" ? (
        <p className="text-text-muted">
          Offers stay open for a limited time. You can check the cost and apply again whenever you are
          ready.
        </p>
      ) : null}

      {app.status === "submitted" || app.status === "in_review" ? (
        <p className="text-text-muted">
          Submitted {formatDate(app.submitted_at)}. We will show the decision here; there is nothing
          you need to do right now.
        </p>
      ) : null}

      <StatusStepper status={app.status} />

      <p>
        <Link href={detailsHref} className="link inline-flex min-h-11 items-center gap-1">
          View application details
          <Icon name="chevron-right" size={18} />
        </Link>
      </p>
    </article>
  );
}
