# ADR 0032: Levels replace loan products; each level carries its own price

- Status: Accepted (owner decision, 2026-11-27)
- Date: 2026-11-27
- Supersedes: the loan products context (ADR 0007 "short-term products", ADR 0027 point 4)
- Builds on: ADR 0007 (borrower limit ladder), ADR 0027 (weekly payments)

## Context

LendWise is not a menu of loan products. A customer has one kind of loan and a level: they start
low and move up each time they repay on time, like Zenka and similar lenders. The owner asked
to remove products from the system completely and to manage interest and fees from the staff
console, not from code.

Until now the limit lived on the level (credit context) and the price (rate, fees, terms) lived
on a separately published product (loan_products context), and the app picked "the" day product.

## Decision

1. **Products are removed.** The `loan_products` context, its HTTP routes
   (`/v1/loan-products…`), its console pages and the dev product seed are deleted. Its tables stay
   in the database, unused, as a record.
2. **Each level has a price.** A level has a limit, a monthly flat interest rate (percent) and a
   processing fee (percent of the amount, taken from the payout). A levels version also sets the
   smallest loan. All are drafted in the console by a levels manager (`product_manager` role) and
   published by someone else (`product_approver`): the existing maker-checker on level versions.
   The monthly rate is capped by `INTEREST_CAP_MONTHLY` (default 2.8%, the Tier 4 cap); the fee
   by 30%.
3. **One loan type.** Every level lends for 1 to 4 weeks, one payment a week (7, 14, 21 or 28
   days). Interest is principal × monthly rate × days ÷ 30, as before.
4. **Pricing identity.** A price is named `level-N` with the levels version number. Applications
   keep the existing fields `product_id` / `product_version` and carry these values. A borrower
   must apply with the price of their own level in the version in force; anything else is
   refused with `409 pricing_changed` and the app reloads the price.
5. **Borrower API.** `GET /v1/me/loan-terms` returns the signed-in borrower's level, limit,
   price and allowed lengths. The public quote endpoint accepts `level-N` and a version.
6. **Existing data.** Migration 0026 copies the published day product's rate, percentage fees
   and minimum amount onto every level of every levels version, so loans are priced exactly as
   before until staff publish new prices. Loans and applications already made keep their terms.
7. **Manual limits.** A credit manager's manual limit may now go up to the top level's limit
   (before: the highest product maximum).

## Consequences

- Staff change interest and fees from Settings › Levels; no deploy is needed.
- Role names stay `product_manager` / `product_approver` in the API (a contract change to rename);
  the console shows them as "Levels manager" and "Levels approver".
- Rates and fees are lending policy: they still need the client's approval before publishing.
