# ADR 0005: Origination decisions are recorded human decisions

- Status: Proposed
- Date: 2026-10-24

## Context

No credit eligibility policy has been approved. Automated scoring without an approved, versioned
policy would be an unapproved lending decision.

## Decision

- A loan officer approves or rejects an application. The domain records the officer id, a
  non-empty reason and a UTC timestamp on every decision.
- An application can be decided once. Approving or rejecting a decided application is a conflict.
- An officer cannot decide an application they submitted.
- Amount and term must fall within the published loan product version the borrower selected.
  The application keeps the product id and version it was assessed against.
- Automated recommendations may be added later only behind an approved, versioned policy, and the
  decision record must then reference that policy version.

## Consequences

- Origination does not compute rates or fees. Offers (a later work item) take pricing from the
  product version.
- Product terms used in tests and the dev app are fixtures, not approved policy.
