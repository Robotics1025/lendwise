# Digital Lending System: engineering contract

These rules bind every human and AI contributor. `CLAUDE.md` imports this file.

## Architecture

- Implement a modular monolith with DDD and hexagonal boundaries.
- Module path shape: `lending.<context>.<layer>`, where layer is one of
  `domain`, `application`, `infrastructure`, `presentation`.
- Domain modules MUST NOT import application, infrastructure or presentation,
  and MUST NOT import third-party packages (standard library only).
- Application modules MUST NOT import infrastructure or presentation.
- A context imports only itself and `lending.shared`. Cross-context integration
  goes through explicit contracts or events, never another context's internals or tables.
- Define abstractions (ports) in the layer that consumes them.
- `lending.main` is the only composition root allowed to wire everything together.
- These rules are enforced by `backend/tests/architecture/`. Do not weaken those tests to make a change pass.

## Domain and money

- Use immutable value objects and lifecycle-aware entities/aggregates.
- Use `Decimal` and explicit ISO 4217 currencies for financial arithmetic. Never `float`.
- All timestamps are timezone-aware UTC.
- Credit decisions and rates come only from approved, versioned policies.
- Loan activation requires verified disbursement.
- A provider timeout is NOT a failed payout: reconcile before retrying.

## Consistency

- Financial commands and webhooks require idempotency keys.
- Commit operational state and durable outbox entries atomically.
- Post balanced, auditable journal entries; reverse rather than delete postings.

## Delivery

- Every new feature includes domain, integration and permission tests.
- Agents work on isolated branches (preferably their own git worktree); never push directly to protected `main`.
- No production secrets, real customer data, real transfers or live policy changes for agents.
- Never report tests as passed unless the execution log shows it.
- Describe assumptions, tests run, risks and unanswered questions in every PR.

## Human checkpoints

Explicit human approval is required for: lending eligibility policy; interest and fees;
compliance interpretation; credit decisions on real applicants; payout enablement;
ledger corrections; production credentials; security exceptions; release merges and deployments.
