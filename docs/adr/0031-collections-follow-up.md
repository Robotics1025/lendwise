# ADR 0031: Collections follow-up on late loans

- Status: Proposed
- Date: 2026-11-27
- Builds on: ADR 0010 (servicing), ADR 0028 (automatic prompts for missed payments)

## Context

Staff chasing late payments had a list of late loans and nothing else. There was nowhere to
record a call, what the borrower said, or a promise to pay, and two people could call the same
borrower on the same day. Loan-servicing systems keep these records next to the loan.

## Decision

- Servicing owns follow-ups: domain `servicing.domain.follow_up` (`FollowUp`, `Promise`,
  `Assignment`), service `servicing.application.follow_ups.FollowUpService`, stores in
  `servicing.infrastructure.follow_up_store`. Tables `servicing.follow_ups` (append-only) and
  `servicing.loan_assignments` (one row per loan), migration 0025.
- A follow-up records how (call, SMS, visit or a written note), whether the borrower was
  reached, their reason for not paying (a fixed list), a note of up to 1,000 characters, and an
  optional promise to pay (amount in the loan's currency and a day not in the past). A reason
  or promise needs the borrower to have been reached.
- A promise is `kept` once the borrower has paid at least the promised amount after the promise
  was made, `waiting` until the promised day ends (Kampala time), and `broken` after it. This is
  computed from the loan's real repayments, never typed in by staff.
- Who: loan officers, credit managers and operations write and can take a loan themselves;
  credit managers and operations can put someone else on a loan or take anyone off; auditors
  read. Borrowers never see follow-ups.
- A follow-up never changes the loan, its balance or its journal. Mistakes are corrected by a
  new record; nothing is edited or deleted.

## Consequences

- The Late loans list shows who is on each loan, the last contact and any promise.
- Late fees, write-offs and restructuring are separate decisions (interest, fees and ledger
  corrections need product-owner approval under AGENTS.md) and are not part of this ADR.
