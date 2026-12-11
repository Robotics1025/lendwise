# ADR 0012: Borrower notifications and scheduled jobs

- Status: Proposed
- Date: 2026-11-11

## Context

Borrowers learned about decisions, payouts and repayments only by opening the app. Every context
already wrote events to an outbox (ADR 0003) except identity, but nothing read them. Reminders
before and after a due date need a scheduler, and so do the offer-expiry job and servicing's
`run_due_work` (ADR 0010), which until now ran only when someone read loans.

## Decision

- A new `notifications` context owns borrower notifications: an inbox (always), push (FCM),
  SMS and email. It imports only itself and `lending.shared`; other contexts reach it only
  through their outbox and small published contracts, wired in `lending.main`.
- **Catalogue.** Fifteen kinds (`identity_verified` ... `referral_joined`), each with English
  wording and an app route in `data.route`. Wording is plain, respectful and never shaming: an
  overdue repayment gets a reminder and an offer of help on days 1, 3 and 7, never a warning or
  a threat. Amounts read "UGX 95,000"; dates "01 Dec 2026". The wording is a draft for the client
  to approve, like the reason code catalogues.
- **Channel policy.** Inbox and push for every kind. SMS for money movement (`money_sent`,
  `payout_failed`, `repayment_received`, `loan_repaid`), the due-today and overdue reminders and
  identity decisions. Email when the borrower has an address. Borrowers can turn push, SMS and
  email off, with one exception: **money movement SMS is always sent**, because it is the
  transactional record that money moved (or failed to) and must not be missable; this needs
  compliance confirmation (AGENTS.md human checkpoint). `limit_increased` and `referral_joined`
  are promotional: outside the inbox they need marketing consent. Marketing consent stays in
  identity (one source of truth); the preferences API reads and writes it there.
- **Outbox feeds.** Each context's store offers a read-only `outbox_feed()` (shared
  `OutboxFeed` contract: entries after a position). Identity gains an outbox (migration 0017)
  with `IdentityVerified`, `IdentityRejected` (only the borrower-facing reason text, never the
  reviewer's note) and `ReferralJoined`, written in the same transaction as the decision or the
  new account. The relay keeps **one cursor per source in the notifications schema**, so source
  contexts stay read-only and never record who read what. The cursor only passes entries older
  than one minute, because a sequence value can become visible before a lower one commits.
- **Idempotency.** One notification per `source_key` (`<source>:<event_id>`, or
  `reminder:<loan>:<instalment>:<kind>[:<day>]`), with an id derived from that key; one
  delivery per `(source_key, channel)`, claimed in the delivery log before sending. A repeated
  relay run, a cursor reset or two relays at once therefore send nothing twice. A crash between
  claim and send leaves the channel `sending` (unsent): a rare missed message is preferred to a
  duplicate, and failed sends are logged, not retried.
- **Reminders.** Servicing publishes `due_facts(today)` (next unpaid instalment per active
  loan); origination publishes `offers_expiring(now, cutoff)`. Reminders use the Kampala date
  and go out only between 08:00 and 20:00 there. If a reminder day is missed, only the latest
  step reached is sent.
- **Senders.** `NOTIFY_PUSH=fcm|fake|off` (FCM HTTP v1 with a service-account JWT from
  `FCM_SERVICE_ACCOUNT_JSON` or `FCM_SERVICE_ACCOUNT_FILE`), `NOTIFY_SMS=africastalking|fake|off`
  (the Africa's Talking adapter, sending without a sender ID so messages go out from its default
  sender), `NOTIFY_EMAIL=smtp|fake|off` (the
  existing `SMTP_*` settings). Development defaults to fakes; production refuses `fake` and
  defaults to FCM when configured, SMS off and SMTP email. Unregistered push tokens are dropped.
- **Scheduler.** `POST /internal/jobs/run`, guarded by `X-Jobs-Secret` equal to `JOBS_SECRET`
  (constant-time compare; 404 while unset), runs offer expiry, servicing's due work, the relay
  and the reminders, each isolated from the others' failures. On Cloudflare a cron trigger calls
  it every five minutes; `create_dev_app` can run the same jobs on a thread with
  `LENDING_JOBS_LOOP=1`.

## Consequences

- Borrowers hear about every decision and money movement, and reminders now exist.
- The cron keeps the Cloudflare container awake (no more sleeping between requests).
- Africa's Talking is the chosen SMS provider; it sends without a sender ID from its default
  sender. Open: compliance sign-off for the always-on money SMS and for the reminder wording;
  client approval of all message text; translations; retrying failed deliveries; paging
  `due_facts` beyond 10,000 active loans.
