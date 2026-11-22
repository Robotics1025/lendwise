# ADR 0027: Loans run 7 to 30 days and are repaid weekly

- Status: Accepted (owner decision)
- Date: 2026-11-23
- Supersedes: [ADR 0026](0026-minimum-61-day-repayment-period.md) (minimum 61-day repayment period)

## Context

ADR 0026 set a 61-day minimum full-repayment period so the borrower app would meet Google Play's
Financial Services policy for personal loans (no full repayment required within 60 days).

On 2026-11-23 the owner, on the client's instruction, decided that a borrower must not be able to
borrow for longer than a month, and that loans are repaid in weekly payments with weekly due
dates and reminders. The owner was told that this conflicts with Google Play's personal-loan
policy and chose to proceed.

## Decision

1. **Term.** Day products allow terms of 7 to 30 days. Month products allow a 1-month term only.
   Checked on draft, revision and publication (`TERM_BOUNDS` in
   `lending.loan_products.domain.terms`), with `422 term_too_short` below the minimum and
   `422 term_too_long` above the maximum. Stored versions still load, so loans already running
   on longer terms keep being serviced.
2. **Weekly payments.** New repayment style `weekly_instalments` for day products. Interest is
   flat, as for single-payment day products: principal × monthly rate × days ÷ 30. One payment
   falls due every 7 days from the payout date and the last one on the final day of the term
   (a 30-day loan: days 7, 14, 21, 28 and 30). Principal and interest are split evenly across
   the payments; the last payment absorbs the rounding. Single-payment day products remain valid.
3. **Reminders and collection.** Servicing already works from the instalment list: each weekly
   due date gets the existing due and overdue reminders, and the borrower repays each one with a
   mobile money prompt (PIN on their phone) from the app.
4. **Interest rate.** Stays a product setting owned by staff: a product manager drafts a version
   with the rate and an approver publishes it (maker-checker, ADR 0007), capped by
   `INTEREST_CAP_MONTHLY`. Apps read the rate from the published product.

## Consequences

- **Google Play risk.** The borrower app may be rejected or removed from Google Play under the
  personal-loan policy. Distribution outside Google Play, or a policy review with Google, is the
  owner's responsibility.
- Published versions with longer terms (Quick loan 61/75/90 days, Personal loan 3–12 months) must
  be replaced through maker-checker with a compliant version (for example Quick loan, 7/14/21/30
  days, weekly payments) and the old ones retired.
- ADR 0026's placeholder products are updated to match.
