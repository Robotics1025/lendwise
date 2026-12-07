# Architecture Decision Records

| ADR | Title | Status |
|---|---|---|
| [0001](0001-modular-monolith-hexagonal.md) | Modular monolith with DDD and hexagonal boundaries | Proposed |
| [0002](0002-money-decimal-explicit-currency.md) | Money is Decimal with an explicit currency | Proposed |
| [0003](0003-idempotency-and-transactional-outbox.md) | Idempotency keys and transactional outbox | Proposed |
| [0004](0004-payment-verification-before-activation.md) | Loans activate only on verified disbursement | Proposed |
| [0005](0005-human-recorded-origination-decisions.md) | Origination decisions are recorded human decisions | Proposed |
| [0008](0008-borrower-profile-and-optional-documents.md) | Borrower profile at onboarding; optional profile photo and income proof | Proposed |
| [0010](0010-loan-servicing.md) | Loan servicing: payout, repayments and closing | Proposed |
| [0011](0011-automatic-identity-review.md) | Automatic identity review through a national ID registry port | Proposed |
| [0012](0012-notifications.md) | Borrower notifications and scheduled jobs | Proposed |
| [0013](0013-data-rights-requests.md) | Data-rights requests in a small privacy context | Proposed |
| [0014](0014-purpose-only-loan-application.md) | The loan application asks only why the borrower wants the loan | Proposed |
| [0015](0015-payment-methods-and-repay-from.md) | Payment methods and repaying from a chosen number | Proposed |
| [0016](0016-support-tickets.md) | Support tickets with a staff chat thread | Proposed |
| [0017](0017-card-repayments-hosted-checkout.md) | Card repayments through a hosted checkout | Proposed |
| [0018](0018-one-loan-at-a-time.md) | One loan at a time | Proposed |
| [0019](0019-admin-on-nextjs-opennext.md) | The staff console runs on Next.js with OpenNext | Proposed |
| [0020](0020-hosting-on-google-cloud.md) | Host LendWise on Google Cloud (Cloud Run, Scheduler, Secret Manager) | Proposed |
| [0021](0021-borrower-profile-photo.md) | The borrower's profile photo is stored on the server | Proposed |
| [0022](0022-borrower-data-integrity.md) | Borrower data integrity: one person one account, clean input, one error shape | Proposed |
| [0025](0025-audit-fixes-dates-assignment-fees-idempotency.md) | Kampala dates, assignee checks, fee limits, applicant caps, idempotency, minimum repayment | Proposed |
| [0026](0026-minimum-61-day-repayment-period.md) | Every product gives at least 61 days to repay in full (supersedes short terms in 0007) | Proposed |
| [0029](0029-gnugrid-crb-identity-registry.md) | GnuGrid CRB as a national ID registry provider (adds to 0011) | Proposed |
| [0030](0030-automatic-credit-bureau-checks.md) | A credit bureau score on every loan application | Proposed |
| [0031](0031-collections-follow-up.md) | Collections follow-up on late loans: notes, promises to pay, who is on it | Proposed |
| [0032](0032-levels-replace-products.md) | Levels replace loan products; each level carries its own interest and fee | Accepted |
| [0033](0033-late-fee-per-missed-week.md) | A late fee for each missed weekly payment, set per level | Accepted |
| [0034](0034-texted-sign-in-codes.md) | Sign-in codes texted through Africa's Talking | Accepted |
| [0035](0035-two-staff-roles-no-assignment.md) | Two staff roles (admin, auditor) and no assigning work to people | Accepted |
| [0036](0036-staff-profile-photos.md) | Staff have profile photos too | Accepted |
| [0037](0037-selfie-is-the-default-profile-photo.md) | The onboarding selfie is the default profile photo | Accepted |

An ADR moves from Proposed to Accepted only when the product owner approves it.
