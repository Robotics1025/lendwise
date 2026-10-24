## Work item

<!-- Issue / ticket id, e.g. LEND-123 -->
Work item: 

## Summary

<!-- What changed and why. Name the bounded context(s) and layer(s) touched. -->

## Assumptions

<!-- Every assumption made where requirements were silent or ambiguous. -->

-

## Tests run

<!--
Never report tests as passed unless the execution log shows it.
Paste the exact commands and their output (trimmed to the summary lines).
New features need domain, integration and permission tests.
-->

```text
$ cd backend
$ uv run ruff check .
$ uv run ruff format --check .
$ uv run mypy
$ uv run pytest -q
```

- [ ] Domain tests added/updated
- [ ] Integration tests added/updated
- [ ] Permission tests added/updated
- [ ] Architecture tests (`backend/tests/architecture/`) pass and were not weakened

## Risks

<!-- Money/ledger correctness, idempotency, consistency, security, migration, rollback. -->

-

## Unanswered questions

-

## Human checkpoints touched

<!-- Tick every area this PR touches. Each ticked item needs explicit human approval before merge. -->

- [ ] Lending eligibility policy
- [ ] Interest and fees
- [ ] Compliance interpretation
- [ ] Credit decisions on real applicants
- [ ] Payout enablement
- [ ] Ledger corrections
- [ ] Production credentials
- [ ] Security exceptions
- [ ] Release merges and deployments
- [ ] None of the above
