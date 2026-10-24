# MVP API contract

Types: `packages/api-types/src/index.ts`. Amounts are decimal strings in UGX; timestamps are ISO 8601 UTC; dates are `YYYY-MM-DD`. Errors use `{error, detail}` with 401/403/404/409/422; FastAPI schema validation errors use `{detail: [...]}`. All state-changing calls require an `Idempotency-Key` header (8–128 characters).

**Endpoints (all under the existing `/v1`; auth via current dev headers):**

| Method + path | Who | Body → Response |
|---|---|---|
| `GET /v1/loan-products/published` | public | → `PublishedProduct[]` (open for applications only) |
| `POST /v1/loan-quotes` | public | `{product_id, product_version, amount, term_months}` → `Quote` |
| `POST /v1/loan-applications` | borrower | existing + `applicant: ApplicantProfile` → `ApplicationView` |
| `GET /v1/me/loan-applications?cursor&limit` | borrower | → `Page<ApplicationView>` |
| `GET /v1/loan-applications?status&assignee&cursor&limit` | loan_officer, credit_manager, auditor | → `Page<ApplicationView>` |
| `POST /v1/loan-applications/{id}/assignment` | loan_officer (self), credit_manager (anyone) | `{assignee_id}` + Idempotency-Key → `ApplicationView` |
| `POST /v1/loan-applications/{id}/decision` | loan_officer, credit_manager | `{outcome, reason_codes: string[1..4], note}` + Idempotency-Key → `ApplicationView` (approve issues offer) |
| `POST /v1/loan-applications/{id}/offer/acceptance` | borrower (owner) | `{quote_total_repayable, confirmation_text}` + Idempotency-Key → `ApplicationView` |
| `GET /v1/loan-applications/{id}/activity` | staff | → `ActivityItem[]` |
| `GET /v1/reason-codes` | staff | → `ReasonCode[]` |
| `GET /v1/origination/metrics` | staff | → `OriginationMetrics` |
| `GET /v1/me` | any authenticated | → `Me` |
| `GET/POST/PATCH /v1/loan-products…` | product_manager, product_approver | per Task B3 |

Borrower-facing responses never include `decision.actor_id` or `decision.note`.

## Accounts and sign-in (added 2026-10-24)

Borrowers create accounts with **Google** or **email + password** (UI modelled on Mailtrap's sign-up).
Staff accounts are created by an admin later; until then staff keep dev header auth in development only.

Sessions: the backend issues an opaque session token (32 random bytes, stored only as a SHA-256 hash,
30-day sliding expiry). Portals keep it in their own httpOnly, Secure, SameSite=Lax cookie and forward it
to the backend as `Authorization: Bearer <token>`. Browsers never see or store the raw token in JS.

| Method + path | Body → Response |
|---|---|
| `POST /v1/auth/signup` | `{email, password}` → `202 {status: "verification_sent"}` — identical response whether or not the email already exists (no account enumeration); an existing verified address gets a "you already have an account" email instead |
| `POST /v1/auth/verify-email` | `{token}` → `200 Session` (marks email verified, signs in); expired/used/unknown token → `422 {error: "invalid_or_expired_token"}` |
| `POST /v1/auth/resend-verification` | `{email}` → `202` always (rate-limited per email: 3/hour) |
| `POST /v1/auth/login` | `{email, password}` → `200 Session`; wrong credentials → `401 {error: "invalid_credentials"}` (same for unknown email); unverified → `403 {error: "email_not_verified"}` |
| `POST /v1/auth/google` | `{id_token}` (Google Identity Services credential) → `200 Session`; backend verifies signature (Google JWKS), `aud` = configured client id, `iss`, expiry, `email_verified`; links to an existing account with the same verified email |
| `POST /v1/auth/logout` | bearer → `204` (revokes the session) |
| `GET /v1/me` | bearer → `Me` (now includes `email`, `email_verified`, `display_name`) |

Rules: password 10–128 characters, hashed with Argon2id; email normalised (trim, lower-case); verification
token 32 random bytes, stored hashed, single use, 24 h expiry; verification email sent through an
`EmailSender` port (dev adapter logs the link; SMTP adapter configured by env, e.g. Mailtrap Email Sandbox);
new borrower accounts get role `borrower`. `borrower_id` used across the API is the account id.
