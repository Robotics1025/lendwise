# ADR 0003: Idempotency keys and transactional outbox

- Status: Proposed
- Date: 2026-10-24

## Context

Clients retry on timeouts. Payment providers deliver webhooks more than once and out of order.
Publishing an event after a database commit can lose the event if the process crashes in between;
publishing before the commit can announce a change that was rolled back.

## Decision

- Every state-changing financial command carries an `Idempotency-Key`. Keys are scoped per actor
  and per command type. The store records a fingerprint of the request and the resulting resource.
  - Same key, same request: return the original result, perform no new work, emit no new events.
  - Same key, different request: reject with a conflict.
- Domain events produced by a command are written to an outbox table in the same transaction as
  the aggregate change and the idempotency record. A separate relay publishes outbox entries.
- Aggregates carry a version for optimistic concurrency. A stale write is rejected, so two
  concurrent decisions on one application cannot both succeed.
- Incoming webhooks will use the same pattern with a durable inbox keyed by provider event id.

## Consequences

- The relay must be at-least-once; consumers must be idempotent.
- The first implementation is in-memory for tests and development. The PostgreSQL adapter must keep
  the same atomicity guarantee and pass the same integration tests.
