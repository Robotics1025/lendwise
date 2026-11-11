# ADR 0012: Data-rights requests in a small privacy context

- Status: Proposed
- Date: 2026-11-11

## Context

Uganda's Data Protection and Privacy Act 2019 (DPPA) gives borrowers rights of access,
correction, objection and deletion, and lets them withdraw consent. The draft privacy policy
(docs/legal/privacy_policy.md) promises an answer within 30 days. Nothing recorded these
requests, their deadlines or the answers, so the company could not show the Personal Data
Protection Office (PDPO) that it handled them.

## Decision

- A new `privacy` context owns the `DataRequest` aggregate: `received`, then `completed` or
  `refused` by staff with a note the borrower can read. `due_at` is 30 days after receipt.
- One open request per borrower and kind, enforced by the domain flow and by a partial unique
  index in PostgreSQL (`privacy.data_requests`, migration 0018).
- Deletion requests carry a fixed retention notice: loan records are kept for the legal
  retention period. The service never deletes loan, ledger or audit data.
- Admin and operations decide; auditors read. Each submission and decision is written to the
  append-only `privacy.audit_log` in the same transaction.
- The borrower is identified by the actor id only. The context reads no other context's data;
  staff carry out the export, correction or deletion in the owning contexts and record the result.

## Consequences

- Staff have a queue with overdue flags; borrowers see the status of their requests.
- Fulfilment is manual. Automating exports or deletions needs contracts with identity,
  origination, credit and servicing, and counsel's retention decisions (docs/legal/README.md).
- The 30-day deadline, the retention wording and the role split are compliance interpretations
  and need human approval before launch (AGENTS.md, human checkpoints).
