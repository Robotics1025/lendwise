# ADR 0033: A late fee for each missed weekly payment

- Status: Accepted (owner decision, 2026-11-28)
- Date: 2026-11-28
- Builds on: ADR 0027 (weekly payments), ADR 0032 (prices on levels)

## Context

Mobile lenders in Uganda charge for late payment (for example a daily percentage on default).
The owner chose a simpler, gentler rule: when a customer misses a weekly payment, charge a
share of that payment, once. Example: a 5,000 weekly payment missed at 2% costs 100.

## Decision

1. Each level has a **late fee**, a percent of a missed weekly payment (0 to 30%), set in the
   console with the level's limit, interest and fee, and published through maker-checker.
   The placeholder levels start at 2%.
2. A loan copies its level's late fee when it opens; changing the level later does not change
   running loans. Loans opened before this ADR have no late fee.
3. The scheduled jobs charge it the day after a weekly payment falls due (Kampala) if that
   payment is not covered: once per missed payment, never daily, rounded to whole shillings.
   Each charge is a balanced journal entry (debit loans receivable, credit fee income).
4. Payments cover late fees first, then the weekly payments in order. The fee is shown to staff
   on the loan and to the borrower in the amount due.

## Consequences

- UMRA caps penalty interest at half the loan's original interest; a few percent of one weekly
  payment stays well under that, but staff must keep the late fee within the cap when publishing.
- The borrower app must show the late fee before the borrower accepts an offer.
