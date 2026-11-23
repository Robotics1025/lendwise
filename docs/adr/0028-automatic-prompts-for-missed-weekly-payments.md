# ADR 0028: Automatic mobile money prompts for missed weekly payments

- Status: Accepted (owner decision)
- Date: 2026-11-23
- Builds on: [ADR 0027](0027-loans-up-to-30-days-weekly-payments.md) (weekly payments)

## Context

Loans are repaid weekly (ADR 0027). The owner asked that a borrower who lets a week pass
without paying gets a mobile money prompt on their phone, where they approve the payment with
their own PIN, in addition to the existing push and SMS reminders.

## Decision

1. When `LENDING_AUTO_COLLECT=1`, the scheduled jobs run asks the provider to collect what is
   overdue on each active loan, on days 1, 3 and 7 after a payment fell due
   (`AUTO_COLLECT_DAYS`), between 09:00 and 18:00 Kampala time (`AUTO_COLLECT_HOURS`).
2. At most one prompt per loan per day (idempotency key loan + date). No prompt while another
   repayment is waiting for the borrower's approval.
3. The prompt goes to the number the loan was paid out to, for the amount overdue (never more
   than the balance). It is an ordinary repayment attempt: the borrower must approve it with
   their PIN, and a refusal or timeout is recorded like any other repayment.
4. Off by default. Nothing is taken without the borrower's approval on their phone.

## Consequences

- The loan agreement and the in-app terms must tell borrowers that missed payments trigger
  these prompts. Owner to confirm the wording with counsel before launch.
- Late fees remain out of scope: none are charged until the owner sets a policy.
- Repeated prompts can annoy borrowers; the days and hours are constants that can be tuned.
