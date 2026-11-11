# ADR 0016: Support tickets with a staff chat thread

- Status: Proposed
- Date: 2026-11-12

## Context

Borrowers had no way to ask for help inside the app. Questions about a late payout, a repayment
or an ID check went to phone calls and chat apps, where nobody could see the history or tell
whether a question had been answered. The mobile app needs a help screen where a borrower opens
a request and talks to the team.

## Decision

- A new `support` context owns the `Ticket` aggregate: a category (`loan`, `repayment`,
  `payout`, `account`, `id_check`, `other`), a subject, a status and a thread of messages from
  the borrower, staff or the system. It imports only itself and `lending.shared` and reads no
  other context's data. The borrower is identified by the actor id only.
- Each ticket gets a reference like `LW-7K2Q9D` that a borrower can read out on the phone. It is
  random and unique (a unique index backs this up).
- A ticket is `open` while it waits for staff and `answered` once staff replied. A borrower
  message moves it back to `open`. The borrower or staff can close it; nobody writes in a closed
  ticket, but staff can reopen it. A borrower can have at most three tickets that are not
  closed, so the queue stays readable; the database enforces this under a per-borrower lock.
- A new ticket gets a fixed acknowledgement from the system right after the borrower's message.
- Each side has a read marker (the last message number it saw), so unread counts do not depend
  on clock precision. Opening a ticket moves the reader's marker; writing in it does too.
  Auditors read without moving anything.
- Operations, loan officers, credit managers and admins read and answer; auditors only read.
  Staff replies sign with the staff member's display name, or "LendWise support" without one.
  Staff replies and status changes go to the append-only `support.audit_log` in the same
  transaction.
- Every change writes its events to `support.outbox`. The notifications relay reads it like the
  other sources (ADR 0012) and turns `StaffReplied` into a `support_reply` notification (inbox,
  push and email) with the first 100 characters of the reply and the route
  `/support/tickets/{id}`.
- Stored in PostgreSQL in the `support` schema (migration 0020), or in memory without a database.

## Consequences

- Borrowers ask for help in the app and see the whole conversation; staff have one queue.
- The app polls the ticket list and the open thread every few seconds for now. Delivering new
  messages by push or a websocket is later work; the support_reply push notification covers the
  case where the app is closed.
- Open: attachments (photos of a receipt), assigning tickets to a staff member, reply-time
  targets, closing idle tickets automatically, and client approval of the acknowledgement text.
