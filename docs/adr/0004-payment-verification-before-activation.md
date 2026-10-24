# ADR 0004: Loans activate only on verified disbursement

- Status: Proposed
- Date: 2026-10-24

## Context

Payout APIs (Flutterwave in sandbox first) acknowledge a request before money moves. A request
can succeed at the provider while our call times out. Retrying blindly can pay a borrower twice.

## Decision

- The application layer defines a `PaymentGateway` port; `FlutterwavePaymentGateway` is an
  infrastructure adapter. Provider secrets never reach frontend code or documentation tools.
- Payment attempts have explicit states: `PENDING`, `SUCCEEDED`, `FAILED`, `UNKNOWN`.
- A timeout or ambiguous response moves the attempt to `UNKNOWN`, never `FAILED`.
- An `UNKNOWN` attempt is reconciled by server-side transaction verification before any retry.
- Webhook signatures are verified, and the transaction is independently verified with the provider
  before it is trusted.
- A loan becomes active only after a `DisbursementVerified` event, never on a request acknowledgment.
- Development uses sandbox credentials only. Live collections and payouts require an authorized
  account, provider product access and legal approval, each signed off by a human.

## Consequences

- Servicing depends on a payments event, not on the payout HTTP response.
- Reconciliation jobs are a required part of the payments context, not an afterthought.
