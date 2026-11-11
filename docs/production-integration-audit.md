# Backend and Flutter production integration audit

Date: 2026-11-05. Checkout: `feature/mobile-app-flutter`, tracked HEAD `1c2df1f`.
The Flutter directory is currently untracked. This review includes its working files.

## Conclusion

The backend and mobile app can share the same lending API. The mobile implementation is an
initial integration, not a production-ready lending application. Installing a debug APK and
forwarding a development API over USB proves launch/connectivity, not production readiness.
The API used for the phone run was `create_dev_app` on local port 8019, with in-memory stores,
placeholder products/limits and an ephemeral document-encryption key. It is not a durable
staging environment. Without configured SMTP, development verification messages go to logs.

No production deployment, credentials, real applicant decision or payment was used in this audit.

## System boundaries

```mermaid
flowchart LR
  Mobile[Flutter borrower app] -->|HTTPS and bearer session| API[FastAPI production factory]
  Borrower[Borrower web server routes] --> API
  Staff[Staff web server routes] --> API
  API --> Identity[Identity and KYC]
  API --> Products[Versioned products]
  API --> Credit[Borrowing limits]
  API --> Origination[Applications and offers]
  Identity --> DB[(PostgreSQL)]
  Products --> DB
  Credit --> DB
  Origination --> DB
  Identity --> Mail[Email provider]
```

Flutter must not connect directly to database tables or duplicate pricing/policy calculations.
The backend remains responsible for permissions, account state, identity approval, limits,
quotes, lending decisions, idempotency and transactional persistence.

## Contract coverage

| Flow | Backend contract | Flutter assessment |
|---|---|---|
| Sign-up and verification | `/v1/auth/signup`, `/verify-email-code`, `/resend-verification` under `/v1/auth` | Wired; six-digit code. Signup progress is not durably resumable. |
| Login/session | `/v1/auth/login`, `/v1/me`, `/v1/auth/logout` | Secure token storage exists; expiry, logout and account switching need correction. |
| Initial password | `POST /v1/me/password` | Correct for first password; incorrectly reused by profile “Change Password”. |
| Password recovery | forgot-password, verify-reset-code, reset-password | Wired; reset returns a session that Flutter discards. |
| Onboarding | `POST /v1/me/onboarding` | Fields map to the contract; draft consent text and edit/resume behavior remain incomplete. |
| Identity | `/v1/me/identity`, documents, submission | Upload/review wired; optional profile/income documents, draft restoration and rejection guidance incomplete. |
| Products and pricing | `/v1/loan-products/published`, `/v1/loan-quotes` | Server calculations and decimal strings used in the routed flow. |
| Borrowing limit | `/v1/me/borrowing-limit` | Amount shown; frozen status and guidance are discarded by mobile state. |
| Application | `POST /v1/loan-applications`, `GET /v1/me/loan-applications` | Submit/history/pagination wired; retry identity and failure paths need stronger guarantees. |
| Offer | Read application, `/{id}/offer/acceptance` under loan-applications | Explicit acceptance wired; backend checks ownership, expiry and quoted total. |
| Disbursement/servicing/repayment/ledger | No implemented context in this checkout | Cannot be made real by connecting prototype screens. Separate backend implementation required. |

## Release blockers and concrete defects

### P1 — Fix before a borrower pilot with real personal data

1. **Financial retries change identity after re-login.**
   `mobileapp/lib/data/credit_api.dart:46` includes the bearer token in the pending-command
   fingerprint. Repeating an unresolved application after obtaining a new session generates
   a different idempotency key. Backend idempotency is scoped to the borrower and key
   (`backend/src/lending/origination/application/service.py:171`), so this can become a new
   application rather than reconciliation of the original request. Use a durable command ID,
   account/environment scope and immutable request body; do not derive operation identity
   from a session secret. Concurrent writes to the pending-command JSON map also need serialization.

2. **Expired sessions and failed logout retain local authentication.**
   `mobileapp/lib/providers/app_state.dart:162` clears credentials only after a successful
   logout request. The backend correctly rejects expired sessions; that response prevents local
   logout. Dashboard 401s become an error string without invalidating the session. Centralize
   unauthorized-response handling and clear all local account state even when revocation fails,
   while accurately distinguishing local logout from confirmed server revocation.

3. **Account-scoped cache is not isolated at login.**
   `_session` replaces the user/token but does not clear applications, borrowing limit or cursor.
   A new login in a reused state object can retain another account's cached data. In-flight
   requests also have no account-generation check. Clear caches on account changes and discard
   responses belonging to an older account/session. This is a client-side privacy defect;
   it does not demonstrate bypass of backend ownership checks.

4. **“Change Password” calls a first-password-only endpoint.**
   `mobileapp/lib/features/dashboard/profile_screen.dart:325` routes to the same setter as
   signup. `backend/src/lending/identity/application/service.py:217` rejects accounts that
   already have a password with `409 password_already_set`. Provide a properly reauthenticated
   password-change contract, or deliberately route to verified password recovery. Preserve
   the session returned by reset, or revoke it if the chosen UX requires a separate login.

5. **SMTP failure logs can expose an active OTP.**
   Verification/reset subjects contain the code; `_sender` logs the subject on an exception
   (`backend/src/lending/identity/application/service.py:511`, `:528`). Remove secret-bearing
   values from logs and test with a failing mail adapter. Mail is attempted after commit with
   exceptions swallowed; a durable delivery job with bounded retries is needed for reliability.

6. **Login abuse protection is incomplete in the inspected application.**
   `IdentityService.login` verifies passwords without an account/IP attempt budget. OTP attempt
   limits and email resend quotas do exist; they are not password-login throttling. No matching
   API gateway throttle configuration was found in the inspected infrastructure. Verify any
   externally managed protection rather than assume it exists. Staff MFA is not implemented.

7. **Identity-field protection is narrower than document encryption.**
   Document blobs are Fernet-encrypted. NIN/card number are stored as plain `Text` and serialized
   without field encryption (`backend/src/lending/identity/infrastructure/postgres.py:182`,
   `:579`); NIN is also copied into the origination applicant snapshot. Inventory every copy,
   restrict access, and design key rotation/retention before migration. Database-volume encryption
   and hosted access policies were not verified. Duplicate-NIN policy needs an explicit decision.

8. **Release configuration is not ready.**
   Android `release` currently uses the debug signing configuration
   (`mobileapp/android/app/build.gradle.kts:36`). There are no enforced mobile staging/production
   environment gates; the API client accepts HTTP. The debug localhost exception is scoped to
   debug resources, but the client should also reject non-HTTPS production endpoints. Production
   backend portal-URL validation accepts HTTP, and its factory permits `LENDING_SEED_DEMO=1`.
   Add explicit environment guardrails and approved signing/secret handling.

### P2 — Integration and operational work before release

- **Typed contracts and error mapping:** screens parse dynamic JSON and some issue HTTP directly.
  Centralize repositories/DTO parsing, multipart transport, validation errors and 401 behavior.
  Keep financial values decimal strings or explicit money types; remove the unrouted `double`
  models and simulated KYC/payment screens from the production source set.
- **Signup resumption:** the token is saved before first-password setup, while restore routes
  only by onboarding completion. `/me` has no password-setup-required field. Persist and/or expose
  a well-defined account setup state rather than infer it from unrelated onboarding state.
- **KYC and profile UX:** current forms reopen empty; KYC GET masks identifiers, so do not expect
  raw identifiers back. Support safe draft/resubmission flows, rejection text, document preview,
  upload cancellation and explicit pending/verified states. Preserve profile data when editing.
- **Consent contract:** Flutter has locally written draft declarations; the backend records
  configured notice versions. There is no demonstrated guarantee that the displayed text matches
  the stored version. Serve versioned approved notices and record exactly what was shown.
- **Limits and dashboard:** retain frozen status, next-limit and explanation fields. A limit
  endpoint failure currently prevents application history from loading in the same refresh;
  make independent resources independently retryable and visibly distinguish stale data.
- **Background work:** durable outbox rows and offer-expiry CLI exist. No outbox publishing worker
  or deployed expiry schedule was identified. Define ownership, retries, monitoring and replay
  before adding consumers; acceptance still checks expiry in the domain.
- **Mobile delivery:** `.github/workflows/ci.yml` only runs backend and web jobs. Flutter source
  is untracked and has no CI checks, signed release build gate or complete mobile/backend E2E.
- **Operations:** validate PostgreSQL migrations, backup restoration, encryption-key recovery,
  readiness, structured redacted logs and alerts in a persistent staging environment. Local
  in-memory checks cannot establish these properties.
- **Authentication follow-up (2026-11-05):** Google sign-in now exchanges Firebase proof for
  a lending session. Native SMS phone ownership verification, authenticated backend endpoints,
  audit persistence and migration `0013` are implemented. Live provider configuration and
  delivery remain unverified. Existing environment files identify `lendwise-65243`, but native
  mobile configuration is missing and Firebase CLI credentials require reauthentication. Apple and biometrics remain
  unimplemented. SMS is not MFA, phone-only login, KYC or a lending eligibility requirement.

### Authentication follow-up validation

- 351 backend tests passed: identity domain, Firebase signature/claim validation, HTTP account
  and permission tests (memory and disposable PostgreSQL), and architecture boundaries.
- 14 Flutter unit/widget tests passed; Flutter analysis clean; backend Ruff and mypy clean.
- Debug APK built and installed on Samsung SM-N976U; launch command succeeded. Build warns
  that Firebase plugins still apply Kotlin Gradle Plugin, a future Flutter compatibility concern.
- Firebase setup, real Google account selection and real SMS delivery are not verified.
- Other release blockers in this audit remain open. No production migration or deployment ran.
  Hide them for the initial release or implement and test their actual contracts.

## Verification evidence

Four isolated Flutter characterization tests were run against fake HTTP responses and fake
secure storage (`/tmp/credit_production_audit_test.dart`). All four reproduced the defects
listed in findings 1–3: changed retry key after reauthentication, retained credentials on failed
logout, retained signed-in state after dashboard 401, and previous-account cached data after
new login. “Passed” here means the defect was reproduced, not that the behavior is acceptable.

The earlier normal Flutter suite had 10 passing tests, clean analysis and a debug APK build.
Those checks did not cover these adverse cases. The earlier local API smoke check covered
health, published products and a nonbinding quote, not the complete authenticated lifecycle.

Focused backend result: **241 passed, 90 deselected, 1 warning in 35.36 seconds**.
Command, from `backend/`:

```sh
env -u PYTHONPATH timeout 90 .venv/bin/python -m pytest -q -m 'not postgres' \
  tests/architecture tests/integration/identity/test_http.py \
  tests/integration/identity/test_password_reset.py \
  tests/integration/origination/test_service_permissions.py \
  tests/integration/test_production_app.py
```

The first sandboxed run stalled and was interrupted; the bounded rerun outside the sandbox
completed. PostgreSQL-marked cases were explicitly excluded, not passed. The warning concerns
the installed Starlette/httpx TestClient combination. This audit does not claim full database,
device E2E, hosted infrastructure, legal compliance or payment-provider verification.
The local interpreter is Python 3.14.5; CI and the container target Python 3.12. Repeat the
release checks on the deployment runtime before treating local results as runtime parity.

## Implementation order and acceptance gates

1. **Correct session and command handling.** Add failing regressions for findings 1–4; implement
   account-scoped state, reliable logout/401 handling, durable command identity and password flows.
   Gate: tests for re-login after timeout, lost response, account switch, revoked token and restart.
2. **Make the mobile contract explicit.** Typed models/repositories, exact setup/verification states,
   shared error behavior, approved versioned notices and removal of production demo code.
   Gate: mobile contract tests against the actual FastAPI app, including rejection/expiry/permissions.
3. **Harden backend security and operations.** Redact mail secrets, durable email delivery, login
   abuse controls, staff authentication hardening, identity-data/key lifecycle and scheduled jobs.
   Gate: security/failure tests and demonstrated recovery against disposable PostgreSQL.
4. **Persistent staging and phone E2E.** Use the production factory with a separate PostgreSQL
   database, fixed encryption key, test email delivery and HTTPS. Run signup → password → profile →
   KYC → staff review → quote → application → decision → offer acceptance on the phone, with
   restarts and network failures. Use synthetic borrowers and explicitly designated test products.
5. **Money movement as a separate domain slice.** Disbursement intent, provider verification,
   timeout reconciliation, activation, schedules, ledger, repayment allocation and reconciliation.
   Gate: balanced postings and idempotent provider simulation before authorized provider testing.
6. **Release gate.** Flutter CI, reviewed signing configuration, release artifact and independent
   review. Human approval remains mandatory for policy, compliance interpretation, credentials,
   real credit decisions, payout enablement and deployments under `AGENTS.md`.

The first production-focused implementation should be step 1; changing the URL alone cannot
resolve the defects above. No runtime behavior was changed by this audit.
