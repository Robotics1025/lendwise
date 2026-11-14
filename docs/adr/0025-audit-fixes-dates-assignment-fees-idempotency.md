# ADR 0025: Kampala dates, assignee checks, fee limits, applicant caps, idempotency, minimum repayment

- Status: Proposed
- Date: 2026-11-14

## Context

A backend audit found gaps that let wrong data or duplicate actions through:

- Overdue days, instalment status and the repaid-on-time outcome used the UTC date, which is
  still yesterday between 00:00 and 03:00 in Kampala. The age check at submission did the same.
- An application could be assigned to any id, including a person who is not staff, a staff
  member who cannot review, or a switched-off account.
- Approval did not look at the borrower's limit again; a freeze or lower limit placed after
  submission was ignored. A limit in another currency was silently skipped.
- A product could be drafted and published with a fixed fee as large as the smallest loan, or a
  percentage fee up to 100%.
- Declared income amounts had no upper bound, and loan applications and onboarding used two
  different income-source lists.
- Support messages, staff replies, ticket status changes and data-request decisions had no
  `Idempotency-Key`, so a retried request could post twice.
- Repayments had no minimum; a borrower could start a UGX 1 collection.

## Decision

1. **Dates.** Business dates are Kampala calendar dates. `lending.shared.domain.calendar`
   provides `KAMPALA` (fixed UTC+3; Uganda has no daylight saving) and `kampala_date(at)`.
   Servicing uses it for every "today"; the loan aggregate uses it for repaid-on-time. The age
   check takes `submitted_on`, the date in origination's configured time zone (Africa/Kampala),
   defaulting to the Kampala date. Timestamps stay UTC (AGENTS.md is unchanged).
2. **Assignment.** Origination gets a `StaffDirectory` port, served in `lending.main` from
   identity accounts. The assignee must exist as staff (`422 assignee_not_found`), hold
   loan_officer or credit_manager (`422 assignee_cannot_review`), and be active
   (`409 assignee_inactive`). With development headers on, a non-UUID id (`officer-1`) counts as
   a header-claimed reviewer; the production app looks up accounts only. The demo seed's
   service also trusts its fake demo officer.
3. **Approval re-checks the limit.** Approve calls the same limit check as submission, with
   wording for staff (`borrowing_frozen` 403, `amount_above_limit` 422). A limit in another
   currency is `409 limit_currency_mismatch` on submit and approve.
4. **Fees.** On draft, revision and publication: a fixed fee must be below `min_amount`; each
   percentage fee and all percentage fees together are at most `MAX_PERCENTAGE_FEE` (30%); the
   fees on `min_amount` must leave something to pay out. Error `422 fee_above_limit`. The check
   is not run when loading stored versions, so older versions still load; publication re-checks
   them. The interest cap check is unchanged.
5. **Applicant answers.** `monthly_income`, `existing_loans` and `weekly_affordable_repayment`
   are at most 1,000,000,000 (a typing-error guard). One shared `IncomeSource` in
   `lending.shared.domain.income`: identity's onboarding values (`salary`, `business`,
   `farming`, `remittances`, `pension`, `other`) plus origination's `casual`. The older
   `salaried` is accepted on input and in stored rows and read as `salary`, so old clients keep
   working; responses now say `salary`. Identity still has its own enum (another agent owns that
   context); a test fails if its values drift outside the shared list.
6. **Idempotency.** `Idempotency-Key` is required on borrower ticket messages, staff replies,
   ticket status changes and data-request decisions; the same key and body replays the stored
   answer, a different body is `409 idempotency_conflict`. Exempt (key optional, accepted):
   opening a ticket and submitting a data request (limit rules stop duplicates), closing a
   ticket (idempotent), payout release and reconcile (state guards: a release needs a held or
   failed payout; reconciling only asks the provider about open payments). The exemptions are
   listed in `docs/api/mvp-contract.md`.
7. **Minimum repayment.** A part-repayment below UGX 500 (`MIN_PART_REPAYMENT`) is
   `422 repayment_below_minimum` with `minimum`; paying the whole balance is always allowed.

## Open questions (human decisions)

- TODO (compliance): do fees count toward `INTEREST_CAP_MONTHLY`? This ADR does not decide it.
  The 30% percentage-fee limit is a sanity guard against typing errors, not an approved fee
  schedule; both need owner and compliance sign-off.
- The UGX 500 minimum and the 1,000,000,000 declared-amount cap are operational guesses to be
  confirmed by the business.
- Identity should adopt the shared `IncomeSource` (and decide whether onboarding offers
  `casual`).

## Consequences

- Clients must send `Idempotency-Key` on the four endpoints above; without it the API answers
  FastAPI's `422 {detail: [...]}`. The admin console and the mobile app need that change.
- New error codes for clients to map: `assignee_not_found`, `assignee_cannot_review`,
  `assignee_inactive`, `limit_currency_mismatch`, `fee_above_limit`,
  `repayment_below_minimum`.
- Stored application rows keep `salaried`; it is normalised when read. No migration.
