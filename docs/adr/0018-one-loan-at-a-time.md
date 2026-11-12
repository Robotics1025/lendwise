# ADR 0018: One loan at a time

- Status: Proposed
- Date: 2026-11-12

## Context

Ugandan mobile lenders let a borrower hold one loan at a time: a new loan opens only after the
current one is repaid. LendWise accepted a new application while another was still in review,
while an offer was still open, or while a loan was being paid out or repaid.

## Decision

1. `POST /v1/loan-applications` answers `409 {error: "loan_in_progress"}` when the borrower
   has an application that is submitted or in review, an approved offer that has not expired,
   or a loan that is awaiting payout or active.
2. Origination checks its own applications and asks the servicing context through a new
   `OpenLoans` port, served in `lending.main` by `ServicingService.has_open_loan`. That method
   first turns accepted offers into loans, so a just-accepted offer counts as an open loan.
3. A rejected application, an expired offer, a failed payout and a repaid loan do not block a
   new application.
4. The demo seed, which shows one application in every status for a single demo borrower,
   builds its service with the rule switched off (`one_loan_at_a_time=False`). Nothing else
   switches it off.
5. The app explains the rule before the borrower starts and points to the open loan or
   application.

## Consequences

- A borrower whose payout failed may apply again while staff resolve the failed payout. If that
  turns out to be wrong in practice, `payout_failed` can be added to the open statuses.
- Raising the number of concurrent loans later is a lending policy change for a human to
  approve.
