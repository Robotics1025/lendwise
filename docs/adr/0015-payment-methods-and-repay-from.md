# ADR 0015: Payment methods and repaying from a chosen number

- Status: Proposed
- Date: 2026-11-12

## Context

A borrower could repay only from the number their loan was paid out to (ADR 0010). In Uganda a
relative or a second SIM often pays, and borrowers keep MTN and Airtel lines side by side. The
mobile app wants a list of numbers to pick from when repaying. The MTN and Airtel prefix rule
lived inside the Flutterwave adapter.

## Decision

- The identity context owns a borrower's payment methods, since it already owns their
  numbers. The SMS-proven sign-in number (or the onboarding number on an account without one)
  is always the primary method. It is not stored again and cannot be removed here.
- Borrowers may add up to five more mobile money numbers, each with an optional label of at
  most 40 characters. They are stored in `identity.payment_methods` (migration 0019), unique per
  borrower. A duplicate, including the primary number, or a sixth number is refused with 409.
  Adds and removes go to the identity audit log in the same transaction, with the number masked.
- Loans are still paid out only to the primary number. Added numbers are for repaying only.
- `POST /v1/me/loans/{id}/repayments` takes an optional `pay_from`. Any MTN or Airtel number is
  accepted, not only saved ones: the holder of that number approves the collection with their
  own PIN, so it cannot take money from anyone who did not agree. Without `pay_from` the
  collection goes to the loan's number, as before.
- The number used is already stored on each payment attempt, so no servicing migration is
  needed. The loan view shows it as `pay_from` on repayments, and `null` on payouts.
- ADR 0004 rules are unchanged: the attempt is committed before the provider call, a timeout is
  `unknown` and reconciled, and `pay_from` is part of the idempotency fingerprint. A refused
  number is rejected before the idempotency key is used.
- The number rule (normalise `07...`, `256...` or `+256...` to `+256XXXXXXXXX`; MTN 76, 77, 78,
  79, 39; Airtel 70, 74, 75) moves to `lending.shared.domain.mobile_money`. Identity, servicing
  and the Flutterwave adapter share it.

## Consequences

- Borrowers can repay from family members' phones. Staff see the masked number on each payment.
- The prefix list is a fixed rule in code. A new MTN or Airtel range needs a code change.
- Card payments are later work. Cards will go through the provider's hosted checkout, so card
  numbers never reach LendWise and our PCI DSS scope stays as small as possible.
- Saved numbers are not verified by SMS. That is acceptable because they can only pay money in,
  never receive it.
