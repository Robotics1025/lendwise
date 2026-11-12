# ADR 0017: Card repayments through a hosted checkout

- Status: Proposed
- Date: 2026-11-12

## Context

Borrowers can repay only by mobile money (ADR 0010, ADR 0015). Some want to pay by card. If card
numbers passed through our API or app, LendWise would carry the full PCI DSS burden: secure
handling, storage rules and audits for every system that touches the card data. ADR 0015 already
said cards would go through the provider's hosted checkout. Flutterwave, our payments provider,
offers one (Flutterwave Standard).

## Decision

- Card numbers never reach LendWise. The borrower types them on Flutterwave's hosted page, opened
  from the app in an in-app browser. Our PCI DSS scope stays as small as it can be (a merchant
  that redirects to a hosted payment page).
- `POST /v1/me/loans/{id}/repayments` takes `method: "card"` (mobile money stays the default).
  As ADR 0004 requires, the repayment attempt is committed first; its id is the provider's
  `tx_ref`. Then the servicing `CardCheckout` port asks Flutterwave (`POST /v3/payments`, card
  only) for a payment link, which is stored on the attempt as `checkout_url` and returned.
- If Flutterwave refuses (a 4xx), the attempt fails. If it times out or answers 5xx, the attempt
  is `unknown`. Either way the API answers `502` and says nothing was paid.
- Status comes only from Flutterwave's verification (`GET /v3/transactions/verify_by_reference`),
  checked by the same reconcile path as mobile money (`run_due_work`, loan reads, staff
  reconcile). `successful` is succeeded, `failed` is failed, and anything else stays pending.
- A success is credited only if the amount and currency Flutterwave reports equal the attempt's.
  Otherwise the attempt fails with reason "amount mismatch", nothing is credited, and a
  `RepaymentFlagged` event goes to the outbox for staff. A confirmed card payment posts the same
  balanced journal entry as a mobile money repayment.
- A checkout still unpaid 30 minutes after it was made fails with reason "checkout expired", and
  the borrower can start a new repayment. We never expire an attempt we could not ask about.
- Flutterwave sends the browser back to the public `GET /v1/payments/card/return`. That page
  asks Flutterwave about the reference at once and ignores the `status` in the link, since anyone
  can type it. The app does not depend on it; it polls the loan.
- Flutterwave needs a customer email. We send the fixed LendWise address from
  `FLUTTERWAVE_CUSTOMER_EMAIL`, so no borrower email is shared; the name is "LendWise borrower".
- Card checkout follows `LENDING_MOBILE_MONEY` with the payout key rules: the fake provider gets a
  fake checkout (development only), Flutterwave gets Flutterwave Standard (a `_TEST` key in
  development only, a live key only with `LENDING_PAYOUTS_APPROVED=1`), anything else has no card
  payments. `PUBLIC_API_URL` sets the return link.
- The development app serves a test checkout page at `/dev/card-checkout/{reference}` for the
  fake provider. The production app never mounts it, and the installer refuses outside
  `LENDING_ENV=development`.
- `method`, `checkout_url` and a failure `reason` live on the attempt inside the stored loan
  document, so no migration is needed. Older attempts read as mobile money.

## Consequences

- Borrowers can repay by card without LendWise handling card data. Our PCI DSS self-assessment
  should still be confirmed with Flutterwave and a qualified assessor before going live.
- Only one repayment waits at a time, so an abandoned checkout blocks a new repayment for up to
  30 minutes.
- A borrower who pays after we expired the checkout is charged but not credited. Flutterwave's
  verification would show the late payment; staff must reconcile it by hand until webhooks or a
  late-payment check exist.
- Card fees, refunds and chargebacks are not handled yet. They need a policy and a human decision.
- Enabling live card payments needs the same human sign-off as live payouts (AGENTS.md).
