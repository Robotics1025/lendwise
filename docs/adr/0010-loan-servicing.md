# ADR 0010: Loan servicing: payout, repayments and closing

- Status: Proposed
- Date: 2026-11-11

## Context

Origination ends when a borrower accepts an offer. Nothing sent the money, took repayments or
closed a loan, so the credit ladder (ADR 0007) never heard that a loan was repaid. ADR 0004 sets
the rules for payouts: verify before activating, and never treat a timeout as a failure.

## Decision

- A new `servicing` context owns the `Loan` aggregate. A loan is opened from an accepted offer
  (origination's published `AcceptedOfferFacts` contract), copying the accepted terms exactly.
  Its id is the application id, so a loan opens once however often it is synced.
- Payouts go to the borrower's SMS-proven sign-in number (identity's `BorrowerIdentityFacts`
  gains `sign_in_phone`), falling back to the onboarding mobile money number.
- Lifecycle: `awaiting_payout` -> `active` (payout verified with the provider) -> `repaid`.
  A failed payout makes the loan `payout_failed`; operations staff may send it again with a new
  reference. A held or unknown payout is never resent blindly.
- Every payment request is an attempt (`held`, `pending`, `succeeded`, `failed`, `unknown`).
  The attempt is committed before the provider call, and its id is the provider reference, so a
  repeated send cannot pay twice. A status check for a reference the provider never saw sends it
  again; any other answer is recorded.
- Repayments are borrower-initiated collections ("approve on your phone"). Only a provider-
  confirmed collection reduces the balance. One collection waits at a time.
- Each money movement posts a balanced journal entry inside the loan and to an append-only
  `servicing.journal_entries` table: disbursement debits `loans_receivable` (total repayable) and
  credits `mobile_money_float`, `fee_income` and `unearned_interest`; a repayment debits the
  float and credits the receivable.
- A fully repaid loan tells credit `repaid_on_time` (paid by the last due date) or `repaid_late`.
- No late charges, penalties or defaults are applied: they need an approved policy.
- Payouts are off unless a provider is configured. Only `FakeMobileMoney` exists so far, and only
  `create_dev_app` may use it (`LENDING_FAKE_MOBILE_MONEY`, on by default there); production
  refuses to start with it and keeps every payout `held`. Enabling real payouts needs provider
  sandbox work, then a human sign-off and production credentials (AGENTS.md).
- Work runs when a borrower or staff member reads loans; `ServicingService.run_due_work` exists
  for a scheduler, which is not wired yet.

## Consequences

- The credit ladder now moves when loans close.
- Real provider adapters (MTN MoMo, Airtel Money or an aggregator), webhooks with signature
  checks, a background scheduler, reminders and collections remain to be built.
- Telling credit happens after the servicing commit. If that call fails it is logged; credit's
  handler is idempotent, so a later resend is safe, but no automatic resend exists yet.

## Update 2026-11-11: ioTec Pay adapter

- `IotecMobileMoney` implements the port against ioTec Pay (spec saved in
  `docs/providers/iotec/`). Our attempt id is ioTec's `externalId`; a 404 on status means ioTec
  never saw the request.
- `IOTEC_MODE=sandbox` (default) moves only ioTec test money (`ITX`) to ioTec's test number and is
  enabled in development only. `IOTEC_MODE=live` keeps payouts held until a human sets
  `LENDING_PAYOUTS_APPROVED=1`.
- Credentials live only in the deploying machine's environment (`backend/.env`, git-ignored).
  `scripts/iotec_sandbox_check.py` checks sandbox credentials without printing them.

## Update 2026-11-11: Flutterwave is the loan provider

- `FlutterwaveMobileMoney` sends payouts as v3 transfers to Uganda mobile money (`MPS`) and takes
  repayments as `mobile_money_uganda` charges. Our attempt id is the transfer `reference` and the
  charge `tx_ref`. The port's `status` now receives the payment kind, so each provider asks the
  right endpoint.
- A charge has no transaction until the borrower approves it, so "not found" is pending, never
  "never sent": resending would prompt the borrower twice.
- `LENDING_MOBILE_MONEY` picks `flutterwave`, `iotec` or `fake`; otherwise Flutterwave wins when
  its key is set. A `_TEST` key runs in development only; a live key needs
  `LENDING_PAYOUTS_APPROVED=1`. ioTec is kept for identity checks (ioTec Verify).
- Open: Flutterwave refuses API transfers until the account has IP whitelisting, even in test
  mode. The API runs on Cloudflare Containers without a fixed outbound IP, so live payouts need
  either a fixed-IP relay or Flutterwave lifting the restriction.

