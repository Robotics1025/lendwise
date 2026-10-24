# ADR 0002: Money is Decimal with an explicit currency

- Status: Proposed
- Date: 2026-10-24

## Context

Binary floating point cannot represent most decimal fractions exactly. Lending amounts,
interest and fees must reconcile to the unit with provider statements and the ledger.

## Decision

- `lending.shared.domain.money.Money` holds a `Decimal` amount and an ISO 4217 currency code.
- Constructing `Money` from a `float` is rejected. API payloads carry amounts as decimal strings.
- An amount may not carry more precision than the currency's minor units (UGX has 0, USD and KES have 2).
- Arithmetic and comparison across different currencies raise an error. No implicit conversion.
- Only currencies listed in the money module are accepted. Adding one is a reviewed change.
- Rounding rules for interest and fee calculations will be specified per product version in a later ADR.

## Consequences

- Clients must send `"amount": "500000"`, not `500000`.
- Interest calculation work must choose and document a rounding mode before implementation.
