# ADR 0007: Personal borrowing limits and short-term (days) products

- Status: Proposed
- Date: 2026-10-28
- Superseded in part by [ADR 0026](0026-minimum-61-day-repayment-period.md): terms of 60 days or less
  (including 7–60 day products) are no longer allowed; every product gives at least 61 days to repay.

## Context

Ugandan mobile lenders (MTN MoKash, Airtel Quick Loan, Zenka, Kwata Sente) give each borrower a
personal limit that starts small and grows with on-time repayment, and most loans run for days
(7–61), repaid in one payment. Our MVP had one product-wide range (UGX 100,000–5,000,000) and
1–12 monthly instalments only. As a licensed money lender the client is bound by the 2.8% per month
interest ceiling (legal notice under the Tier 4 Microfinance Institutions and Money Lenders Act,
November 2024) and UMRA's digital lending rule that charges on a defaulted loan may not exceed 50% of
the amount lent.

## Decision

1. Every borrower has a **borrowing limit** derived from a versioned **limit policy** (levels, start
   level, promotion and demotion rules). The policy is authored and published with maker-checker, like
   products. Values are drafts until the client approves them.
2. An application above the borrower's current limit is refused (`422 amount_above_limit`). The limit is
   also capped by the product's maximum.
3. Promotion: after each loan repaid in full on or before its due date, move up one level. Late (repaid
   after the due date): stay. Defaulted (more than `default_after_days` overdue): drop to the start level and
   freeze new applications until repaid. Until loan servicing exists these rules are implemented and tested in
   the domain and triggered by a `LoanClosed` fact; no repayments are recorded yet.
4. A credit manager may set a borrower's limit manually with a reason; it is audited and overrides the
   ladder until the next ladder event.
5. Products gain a term unit (`day` or `month`), an explicit list of allowed terms and a repayment style
   (`single` payment or `monthly_instalments`). Day products price interest as flat simple interest:
   principal × monthly rate × days / 30, plus fees.
6. Publishing a product whose monthly interest rate exceeds `INTEREST_CAP_MONTHLY` (default 2.8) is refused
   (`422 rate_above_cap`). Whether fees count toward the cap is a compliance question for the client.
7. When collections arrive, total charges on a defaulted loan are capped at 50% of principal.

## Consequences

- `term_months` becomes `term` + `term_unit` across quotes, applications and portals (breaking change, done in
  one release).
- Limits depend on repayment history that does not exist yet; until then borrowers stay at their start level
  unless a credit manager adjusts them.
