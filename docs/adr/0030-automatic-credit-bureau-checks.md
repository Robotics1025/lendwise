# ADR 0030: A credit bureau score on every loan application

- Status: Proposed
- Date: 2026-11-26
- Builds on: ADR 0005 (human decisions), ADR 0029 (GnuGrid CRB)

## Context

The product owner wants a credit reference score for every loan application, automatically,
so staff see it when they review. GnuGrid CRB's Credit Score API v1.04 gives a CRB score (from
lenders' records) and an MNO score (from mobile money use) for an individual by NIN and phone,
with the applicant's consent (`credit_reference_check` is required at onboarding). Every score
is billed by GnuGrid.

## Decision

- Origination owns the check: port `CreditBureau` and store `CreditCheckStore` in
  `origination.application.credit_checks`; `GnuGridCreditScores` and the stores in
  `origination.infrastructure`. Table `origination.credit_checks` (migration 0024), one row per
  check; the newest per application is shown.
- When: right after an application is submitted, as a background task after the response (the
  applicant never waits); the scheduled jobs also check open applications without one, and
  retry checks that got no answer at most once an hour; staff with a decider role can ask again.
- Results: `scored`, `no_file` (the bureau has nothing on the person; an answer, not an error)
  or `unavailable` (outage, keys, subscription or float; retried). Scores and default
  probabilities are `Decimal`, stored as strings.
- Reading: loan officers, credit managers and auditors (`GET .../credit-check`); re-running:
  loan officers and credit managers (`POST .../credit-check`). Borrowers never see it.
- The score informs staff only. It approves or rejects nothing: automatic credit decisions need
  an approved, versioned policy and a human checkpoint (AGENTS.md).
- Configuration: `CREDIT_BUREAU=gnugrid` with the `GNUGRID_*` keys; default off.

## Consequences

- Cost: one bureau score per application (and per staff re-run). Applications rejected for other
  reasons are still scored.
- Bureau data is personal credit data: kept only with the application, shown only to staff.
- Live use needs GnuGrid's live URL and a credit-score subscription with float on the account.
