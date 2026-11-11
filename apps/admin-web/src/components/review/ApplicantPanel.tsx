import type { ApplicantProfile } from "@lendwise/api-types";

import { formatIsoDate, humanise, money } from "@/lib/format";

import { Icon } from "../Icon";
import { EmptyState } from "../StateViews";
import { Fields } from "./Fields";

/** Income answers are optional since ADR 0014: the app asks only for the purpose. */
const NOT_ASKED = "Not asked";

/** What the borrower declared when applying. Only the ID check verifies identity details. */
export function ApplicantPanel({ applicant }: { applicant: ApplicantProfile | null }) {
  if (!applicant) return <EmptyState icon="user" title="No applicant details">This application was submitted without an applicant profile.</EmptyState>;
  return (
    <div className="space-y-4">
      <p className="notice-info flex items-center gap-2">
        <Icon name="info" size={18} className="shrink-0 text-info" />
        Self-declared — not verified
      </p>
      <Fields
        columns={3}
        rows={[
          ["NIN", <span key="n" className="font-mono">{applicant.nin}</span>],
          ["Date of birth", formatIsoDate(applicant.date_of_birth)],
          ["Mobile Money number", <span key="m" className="font-mono">{applicant.mobile_money_number}</span>],
          ["Income source", applicant.income_source == null ? NOT_ASKED : humanise(applicant.income_source)],
          ["Monthly income", <span key="i" className="tabular-nums">{applicant.monthly_income == null ? NOT_ASKED : money(applicant.monthly_income)}</span>],
          ["Existing loan repayments", <span key="e" className="tabular-nums">{applicant.existing_loans == null ? NOT_ASKED : money(applicant.existing_loans)}</span>],
          ["Can repay weekly", <span key="w" className="tabular-nums">{applicant.weekly_affordable_repayment == null ? NOT_ASKED : money(applicant.weekly_affordable_repayment)}</span>],
          ["Purpose", applicant.purpose],
        ]}
      />
    </div>
  );
}
