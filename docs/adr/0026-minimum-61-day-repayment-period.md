# ADR 0026: Every product gives at least 61 days to repay in full

- Status: Proposed
- Date: 2026-11-17
- Supersedes: the short-term (7–60 day) parts of [ADR 0007](0007-borrower-limits-and-short-term-products.md)

## Context

ADR 0007 modelled LendWise on Ugandan mobile lenders whose loans run 7–61 days and are repaid in
one payment, and the placeholder "Quick loan" offered 7, 14 and 30 days. Google Play's Financial
Services policy for personal loans does not allow apps that require full repayment in 60 days or
less from the date the loan is issued. The borrower app is distributed through Google Play, so
short products would get the app removed.

On 2026-11-15 the owner decided: every product's full-repayment period must be at least 61 days.

## Decision

1. **Minimum term.** Every allowed term of a product gives at least 61 days to repay in full.
   Per term unit (`MIN_TERM_BY_UNIT` in `lending.loan_products.domain.terms`):
   - `day`: at least 61 days;
   - `week`: at least 9 weeks (63 days). There is no week unit yet; the rule is recorded so a
     week unit added later is covered without another decision;
   - `month`: at least 3 months (a 2-month term can be 59–62 calendar days, so it is not safe).
2. **Where it is checked.** On draft, revision and publication, like the fee limits (ADR 0025).
   Error `422 term_too_short` with `minimum` and `term_unit` and a plain `detail`. The value
   object does not refuse short terms, so versions stored before this rule still load and loans
   already running on them keep being serviced; publication re-checks a draft saved earlier.
3. **Placeholder products** (`config/dev-seed-products.json`, used by the dev app,
   `seed-placeholder-products` and the demo seed) become, still PLACEHOLDER and not lending
   policy:
   - Personal loan: 3–12 months, monthly instalments;
   - Quick loan: 61, 75 or 90 days (about 2–3 months), one payment.
   Weekly instalments over 9–13 weeks would suit a quick loan better; that needs a week term
   unit and weekly schedules in origination and servicing, which is separate work.
4. **What stays from ADR 0007.** Borrowing limits, the limit ladder, the day/month term units,
   flat interest for day products and the 2.8% interest cap are unchanged. Only the 7–60 day
   terms are withdrawn.

## Consequences

- **Before launch, live published versions must be replaced through maker-checker.** A database
  seeded before this ADR (for example with `seed-placeholder-products` or `LENDING_SEED_DEMO=1`)
  still holds Quick loan v1 with 7/14/30-day terms and Personal loan v1 with 1–2 month terms.
  `seed-placeholder-products` does not touch an existing product. A product manager must draft a
  compliant next version and a product approver must publish it (which closes the old version
  for new applications), or retire the old version.
- Origination still accepts applications against an already-published short version until it is
  replaced; this ADR does not block them at submission, because the fix is to replace the
  version, not to strand borrowers mid-application.
- `scripts/seed_local_data.py` skips published products with short terms and stops with a
  message if none is left.
- Client apps need a message for `term_too_short` (staff console product form).
- Open question (owner): whether to build weekly instalments for the Quick loan.
