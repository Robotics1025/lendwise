# ADR 0001: Modular monolith with DDD and hexagonal boundaries

- Status: Proposed
- Date: 2026-10-24

## Context

The platform covers identity, customers, loan products, origination, payments, servicing,
accounting and operations. The team is small and AI-assisted. Distributed services would add
network failure modes, deployment overhead and cross-service consistency problems before the
domain is well understood.

## Decision

Build one deployable FastAPI backend split into bounded contexts under `lending.<context>`.
Each context has four layers:

| Layer | May import |
|---|---|
| `domain` | same context `domain`, `lending.shared.domain`, standard library |
| `application` | `domain`, `application` |
| `infrastructure` | `domain`, `application`, `infrastructure` |
| `presentation` | `domain`, `application`, `presentation` |

A context may import only itself and `lending.shared`. `lending.main` is the composition root.
Ports are declared in the layer that consumes them. Automated tests in
`backend/tests/architecture/` enforce these rules on every CI run.

## Consequences

- Contexts can later be extracted to services because their seams are explicit.
- Some duplication across contexts (for example, origination keeps its own snapshot of product
  terms) is accepted in exchange for independent models.
- Any change to the rules requires a new ADR and an update to the architecture tests.
