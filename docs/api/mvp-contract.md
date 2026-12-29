# MVP API contract

Types: `packages/api-types/src/index.ts`. Amounts are decimal strings in UGX; timestamps are ISO 8601 UTC; dates are `YYYY-MM-DD`. Errors use `{error, detail}` with 401/403/404/409/422, plus `fields: [{field, message}]` when the field at fault is known (ADR 0022). Schema validation errors are `422 {error: "invalid_request", detail, fields}`: `field` is a dotted path into the body (`profile.district`, or `body` for malformed JSON) and `message` is a plain sentence that never repeats the submitted value. See "Borrower data integrity" below. All state-changing calls require an `Idempotency-Key` header (8–128 characters); a missing required key is FastAPI's `422 {detail: [...]}`. Exemptions (key optional, accepted when sent): `POST /v1/me/support/tickets` and `POST /v1/me/data-requests` (their one-open/limit rules stop duplicates; a key replays), `POST /v1/me/support/tickets/{id}/close` (closing twice changes nothing), and `POST /v1/loans/{id}/payout` and `POST /v1/loans/{id}/payments/{payment_id}/reconcile` (state guards: a release needs a held or failed payout, and reconciling only asks the provider about open payments, never resending money blindly). Business dates (due dates, days overdue, ages) are Kampala calendar dates (UTC+3), ADR 0025.

**Endpoints (all under the existing `/v1`; auth via current dev headers):**

| Method + path | Who | Body → Response |
|---|---|---|
| `GET /v1/loan-products/published` | public | → `PublishedProduct[]` (open for applications only) |
| `POST /v1/loan-quotes` | public | `{product_id, product_version, amount, term_months}` → `Quote` |
| `POST /v1/loan-applications` | borrower | existing + `applicant: ApplicantDetails` → `ApplicationView`; the backend copies `nin`, `date_of_birth` and `mobile_money_number` into the stored `ApplicantProfile` from the borrower's account; only `applicant.purpose` is required, and `income_source`, `monthly_income`, `existing_loans` and `weekly_affordable_repayment` are optional and returned as `null` when not sent (ADR 0014); `income_source` is one of `salary`, `business`, `farming`, `casual`, `remittances`, `pension`, `other` (the older `salaried` is still accepted and returned as `salary`); each declared amount is at most `1000000000` (`422`, naming the field) (ADR 0025); identity must be `pending` or `verified` (else `403 {error: "identity_not_submitted"}`); one loan at a time: `409 {error: "loan_in_progress"}` while an application is submitted or in review, an offer is open, or a loan is awaiting payout or active (ADR 0018) |
| `GET /v1/me/loan-applications?cursor&limit` | borrower | → `Page<ApplicationView>` |
| `GET /v1/loan-applications?status&cursor&limit` | admin, auditor | → `Page<ApplicationView>` |
| `POST /v1/loan-applications/{id}/decision` | admin | `{outcome, reason_codes: string[1..4], note}` + Idempotency-Key → `ApplicationView` (approve issues offer; approve → `409 {error: "identity_not_verified"}` unless the borrower's identity is `verified`; approve checks the borrower's current limit again: `403 {error: "borrowing_frozen"}`, `422 {error: "amount_above_limit", limit}`, `409 {error: "limit_currency_mismatch"}` when the limit is in another currency (also on submit), ADR 0025) |
| `POST /v1/loan-applications/{id}/offer/acceptance` | borrower (owner) | `{quote_total_repayable, confirmation_text}` + Idempotency-Key → `ApplicationView` |
| `POST /v1/loan-applications/{id}/offer/decline` | borrower (owner) | (no body) + Idempotency-Key → `ApplicationView` (`status: "offer_declined"`, emits `OfferDeclined`, immediately unblocks a new application; non-owner `404`, staff `403`, expired/closed/already-decided `409`) |
| `GET /v1/loan-applications/{id}/activity` | staff | → `ActivityItem[]` |
| `GET /v1/reason-codes` | staff | → `ReasonCode[]` |
| `GET /v1/origination/metrics` | staff | → `OriginationMetrics` |
| `GET /v1/me` | any authenticated | → `Me` |
| `GET/POST/PATCH /v1/loan-products…` | admin | per Task B3 |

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
| `POST /v1/auth/login` | `{email, password}` → `200 Session`; wrong credentials → `401 {error: "invalid_credentials"}` (same for unknown email); 5 consecutive wrong passwords → `429 {error: "login_locked"}` for 15 minutes (cleared on password reset or successful login after expiry); unverified → `403 {error: "email_not_verified"}` |
| `POST /v1/auth/google` | `{id_token}` — a **Firebase Authentication** ID token from `signInWithPopup(GoogleAuthProvider)` in the portal → `200 Session`; backend verifies it without any service account: RS256 signature against Google's securetoken JWKS (`https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com`), `aud` = `FIREBASE_PROJECT_ID`, `iss` = `https://securetoken.google.com/<FIREBASE_PROJECT_ID>`, `exp`/`iat`/`auth_time` sane, `sub` non-empty, `firebase.sign_in_provider` = `google.com`, `email_verified` true; links to an existing account with the same verified email. If `FIREBASE_PROJECT_ID` is unset → `503 {error: "google_not_configured"}` |
| `POST /v1/auth/logout` | bearer → `204` (revokes the session) |
| `GET /v1/me` | bearer → `Me` (now includes `email`, `email_verified`, `display_name`, `profile`) |
| `PATCH /v1/me/staff-profile` | staff + `{full_name}` → `200 Me` with the new `display_name`; same name rules as onboarding; audited as `staff.renamed`; borrowers get 403 |
| `POST /v1/me/staff-password` | staff + `{current_password, new_password}` → `200 Session` (a fresh token). Wrong current password → `422 wrong_current_password` (not 401, so clients keep the session); new password must meet the password policy and differ from the old one (422). Every other session and unused set-password link is revoked; audited as `staff.password_changed`; a notice is emailed; borrowers get 403 |
| `POST /v1/me/onboarding` | bearer + `{full_name, mobile_money_number, consents: {privacy_notice: true, credit_reference_check: true, accurate_information: true, identity_verification: true, marketing: boolean}, profile: BorrowerProfile}` → `200 Me` with `onboarding_completed: true` and `profile` set; `privacy_notice`, `credit_reference_check`, `accurate_information` and `identity_verification` must be `true` (422 otherwise); all five consent keys are required booleans; stores each consent with its timestamp and the notice version (`config/consents.json`); `full_name` 2–100 chars of letters (accented too), spaces, apostrophes, hyphens and dots; `mobile_money_number` an MTN or Airtel Uganda number typed as `07…`, `256…` or `+256…` (stored and returned as `2567…`), and for a phone sign-in account it must be the sign-in number (`422 payout_number_mismatch`); `profile` rules below. While the identity is `pending` or `verified`, `full_name` and `mobile_money_number` cannot change (`409 profile_locked`); other answers can. If the profile `gender` disagrees with the NIN's sex letter → `422 nin_gender_mismatch`. Idempotent (re-submitting updates the profile and keeps each consent's first timestamp unless its answer or notice version changed); every change is audited as `onboarding_changed` |

`BorrowerProfile` (added 2026-10-31, ADR 0008; strict object). Wrong JSON types, unknown keys, a missing field or an
unknown `employment_status`/`income_source` value → FastAPI's `422 {detail: [...]}`. Text is whitespace-collapsed
before length checks; length and income rule failures are `422 {error: "domain_rule_violation", detail}`:

| Field | Rule |
|---|---|
| `nationality` | `"Ugandan"` (`"UG"` accepted); anything else → `422` |
| `district` | one of `config/uganda_districts.json` (case-insensitive; stored upper case, e.g. `"WAKISO"`); unknown → `422 {error: "unknown_district"}` |
| `address` | string, 2–200 chars (village, parish or area) |
| `employment_status` | `"employed"` \| `"self_employed"` \| `"student"` \| `"unemployed"` \| `"other"` |
| `occupation` | string, 2–100 chars |
| `employer` | string ≤ 150 chars, or `null`; blank → `null`; may be omitted (→ `null`) |
| `income_source` | `"salary"` \| `"business"` \| `"farming"` \| `"remittances"` \| `"pension"` \| `"other"` |
| `monthly_income` | decimal **string** of whole UGX (`^[0-9]{1,10}$`, e.g. `"1200000"`), 0 ≤ value ≤ 1,000,000,000; no fraction digits, sign or exponent. Stored as Decimal + `UGX`; returned the same way (`"1200000"`) |
| `home_latitude`, `home_longitude` | optional numbers (WGS 84), sent together or not at all, inside Uganda (lat −1.8…4.5, lng 29.3…35.3); the pin from the app's "Use my current location" (added 2026-11-23) |

`Me.profile` is `null` before onboarding, and also for accounts onboarded before 2026-10-31 (no profile was
collected then; `onboarding_completed` stays `true`). Portals should send a borrower with `profile: null` back
through onboarding to fill it in. Profile values are self-declared and unverified; no credit rule reads them yet.

Rules: password 10–128 characters, hashed with Argon2id; email normalised (trim, lower-case); verification
token 32 random bytes, stored hashed, single use, 24 h expiry; verification email sent through an
`EmailSender` port (dev adapter logs the link; SMTP adapter configured by env — the client uses **Gmail SMTP**: `smtp.gmail.com`, port 587, STARTTLS, Gmail address + 16-character App Password);
new borrower accounts get role `borrower` and `onboarding_completed: false` until `POST /v1/me/onboarding` succeeds; portals send signed-in borrowers to onboarding until then. `borrower_id` used across the API is the account id.

### Password recovery (added 2026-11-01)

For borrowers and staff alike. Three public steps, each answered without revealing whether an account exists.

| Method + path | Body → Response |
|---|---|
| `POST /v1/auth/forgot-password` | `ForgotPasswordRequest {email}` → always `202 {status: "reset_code_sent"}` (unknown, unverified or deactivated accounts, malformed emails and throttled requests get the same answer and no email). An active account with a verified email is emailed a 6-digit recovery code, subject `Your password reset code: 123456`. At most one code a minute per account (shared with sign-up codes) and 3 emails an hour per address |
| `POST /v1/auth/verify-reset-code` | `VerifyResetCodeRequest {email, code}` (`code` exactly `^[0-9]{6}$`, else FastAPI `422`) → `200 ResetCodeView {reset_token, expires_at}`; a wrong, expired, used, exhausted or unknown code (or one issued for sign-up) → `422 {error: "invalid_or_expired_code", detail: "That code is wrong or has expired."}`, the same every time |
| `POST /v1/auth/reset-password` | `ResetPasswordRequest {reset_token, password}` → `200 Session` (a fresh session, as from login); password outside 10–128 chars → `422 {error: "domain_rule_violation", detail}` (the token is not spent); unknown, expired or used token → `422 {error: "invalid_or_expired_token", detail}`. On success every existing session of the account is revoked and a "Your password was changed" email is sent |

Rules: the recovery code comes from the `secrets` CSPRNG, is stored only as a SHA-256 digest bound to the account,
lasts 15 minutes and dies after 5 wrong guesses; a correct guess consumes it. An account holds one emailed code at a
time, tagged with its purpose (`verify_email` or `reset_password`): a recovery code is never accepted by
`/v1/auth/verify-email-code` and a sign-up code never by `/v1/auth/verify-reset-code`; requesting a recovery code replaces
an outstanding sign-up code. `reset_token` is 32 random bytes (URL-safe base64), stored only as a SHA-256 digest
(`email_verification_tokens`, purpose `reset_password`), single use, valid 15 minutes; issuing one retires the account's
other unused emailed tokens. Portals should keep `reset_token` out of URLs and browser storage.

### Configuration (never commit real values; `.env` files are gitignored)

Backend (`backend/.env`): `FIREBASE_PROJECT_ID`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_STARTTLS=true`,
`SMTP_USER=<gmail address>`, `SMTP_PASSWORD=<Gmail App Password>`, `SMTP_FROM="LendWise <gmail address>"`,
`BORROWER_PORTAL_URL`.
Borrower portal (`apps/borrower-web/.env.local`): `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`,
`NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` (Firebase web config is public by design; access is
controlled by Firebase Auth authorised domains). If unset, the Google button renders disabled.

## Identity verification (added 2026-10-24, ADR 0006)

| Endpoint | Rule |
|---|---|
| `GET /v1/me/identity` | borrower → `IdentityView` (status `not_started` until anything is saved) |
| `PUT /v1/me/identity` | borrower + `{nin, card_number, date_of_birth}` → `IdentityView`. A NIN (any case) or card number already on another account whose identity is `pending` or `verified` → `409 {error: "nin_in_use", detail: "This National ID is already linked to another LendWise account. Contact support."}` (audited as `identity.nin_in_use`); a NIN whose sex letter disagrees with the onboarding gender → `422 nin_gender_mismatch`. `nin`: 14 characters, upper-cased, `^C[MF][A-Z0-9]{12}$`; `card_number`: `^[0-9]{9}$`; `date_of_birth`: ISO date, age 18–75 today (Africa/Kampala). Allowed while status is `not_started`, `in_progress` or `rejected` (else `409 {error: "identity_locked"}`); sets status `in_progress` |
| `POST /v1/me/identity/documents` | borrower, `multipart/form-data` with `kind` (`id_front`, `id_back`, `selfie`, `profile_photo`, `income_proof`) and `file` (JPEG, PNG or WebP by magic bytes, ≤ 5 MB, ≥ 600 px on the short side; `income_proof` may instead be a PDF, recognised by its leading bytes `%PDF-`, ≤ 5 MB) → `201 IdentityView`. Replaces the earlier document of the same kind. Images are re-encoded to JPEG (metadata stripped); PDFs are stored as sent; both are encrypted at rest. `profile_photo` and `income_proof` are optional and never required for submission. Same locking as PUT. `413 {error: "file_too_large"}`, `415 {error: "unsupported_image"}` (also a PDF for any kind other than `income_proof`), `422 {error: "image_too_small"}`, `422 {error: "duplicate_document"}` when the image is already this identity's `id_front`, `id_back` or `selfie`. Bodies over 6 MB are refused before parsing with `413 file_too_large`. Staff PDF downloads come with `Content-Disposition: attachment` and `Content-Security-Policy: sandbox` |
| `POST /v1/me/identity/submission` | borrower → `IdentityView` with status `pending`; requires details + `id_front` + `id_back` (+ `selfie` when `KYC_REQUIRE_SELFIE=true`), else `422 {error: "identity_incomplete", missing: string[]}`. `KYC_REQUIRE_SELFIE` defaults to `true` in the production app. The NIN is re-checked here (`409 nin_in_use`) |
| `GET /v1/identity-reviews?status&cursor&limit` | admin, auditor → `Page<IdentityReview>` (oldest submitted first) |
| `GET /v1/identity-reviews/{account_id}` | admin, auditor → `IdentityReview` |
| `GET /v1/identity-reviews/{account_id}/documents/{kind}` | admin → `image/jpeg` bytes, or `application/pdf` for a PDF `income_proof`; `Cache-Control: no-store`; every read is recorded in the audit log |
| `POST /v1/identity-reviews/{account_id}/decision` | admin + `{outcome: "verify" \| "reject", reason_code, note}` + Idempotency-Key → `IdentityReview`. Only from `pending` (else `409`). Reject reason codes (draft, `config/identity_reason_codes.json`): `ID_UNREADABLE`, `ID_DETAILS_MISMATCH`, `NAME_MISMATCH`, `SELFIE_MISMATCH`, `ID_EXPIRED_OR_INVALID`; verify uses `ID_OK`. A rejected borrower can correct and resubmit |

Status flow: `not_started` → `in_progress` (details or a document saved) → `pending` (submitted) → `verified` | `rejected` (→ `in_progress` on any change).
Testing aid (2026-11-23): `KYC_TEST_AUTO_APPROVE` (comma-separated `+2567XXXXXXXX` sign-in numbers) verifies those numbers at submission (`decided_by` `verifier:test-numbers`, reason `ID_OK`); `POST /v1/me/identity/submission` while `pending` re-checks only those numbers and is otherwise unchanged. Use Firebase test numbers or the team's phones only; clear it before launch.
`IdentityView.documents` and `IdentityReview.documents` items are `{kind, uploaded_at, content_type}` with
`content_type` `"image/jpeg"` or `"application/pdf"`, listed in the order `id_front`, `id_back`, `selfie`,
`profile_photo`, `income_proof`.
`Me` gains `identity_status`. The verifier is a port (`IdentityVerifier`); the first adapter is manual officer review. Backend config: `KYC_ENCRYPTION_KEY` (Fernet key, required outside tests), `KYC_STORAGE_DIR` (dev filesystem adapter), `KYC_REQUIRE_SELFIE` (default `false`).

## Staff accounts and admin sign-in (added 2026-10-25)

Staff use the same accounts, sessions and `POST /v1/auth/login` as borrowers; their `Me.roles` hold staff roles
(`admin` or `auditor`, ADR 0035) and never
`borrower`. There is no public staff sign-up and no Google sign-in for staff.

| Endpoint | Rule |
|---|---|
| `python -m lending.main create-staff --email E --name N --roles r1,r2` | CLI for the first admin and emergencies; creates an unverified staff account and prints a one-time set-password link `{ADMIN_PORTAL_URL}/set-password?token=…` (also emailed) |
| `POST /v1/staff` | admin + `{email, full_name, roles: StaffRole[1..]}` + Idempotency-Key → `201 StaffMember`; emails an invite with the set-password link (72 h, single use). Existing email → `409 {error: "email_in_use"}` |
| `GET /v1/staff?cursor&limit` | admin, auditor → `Page<StaffMember>` |
| `PATCH /v1/staff/{id}` | admin + `{roles?, active?}` → `StaffMember`; an admin cannot remove their own `admin` role or deactivate themselves (`409`); deactivating revokes all sessions |
| `POST /v1/auth/set-password` | `{token, password}` → `200 Session` (marks email verified; used for staff invites); invalid/expired → `422 {error: "invalid_or_expired_token"}` |
| `POST /v1/auth/login` | unchanged; a deactivated account → `403 {error: "account_disabled"}`; staff sessions expire after 12 h |

The admin portal (`apps/admin-web`) signs in with `POST /v1/auth/login`, keeps the token only in an httpOnly cookie (`lw_staff_session`), and shows
"This portal is for LendWise staff" (403 page) when the account has no staff role. Dev header auth is removed from the admin portal.
Backend config: `ADMIN_PORTAL_URL` (default `http://localhost:3001`).

## Borrowing limits and short-term products (added 2026-10-28, ADR 0007)

**Breaking change:** every `term_months` field (quote request and `Quote`, application request and `ApplicationView`,
`PublishedProduct.min_term_months/max_term_months`) is replaced by `term: number` plus `term_unit: "day" | "month"`.
`PublishedProduct` gains `term_unit`, `allowed_terms: number[]` (ascending) and `repayment_style: "single" | "monthly_instalments"`
and drops `min_term_months`/`max_term_months`. A `single` product's quote has exactly one instalment due `term` days after disbursement.
Day products: interest = principal × monthly_interest_rate × term / 30 (flat, rounded to whole UGX the same way as today), plus fees.

| Endpoint | Rule |
|---|---|
| `GET /v1/me/borrowing-limit` | borrower → `BorrowingLimit` |
| `POST /v1/loan-quotes` | public; unchanged apart from `term`/`term_unit`; `422 term_not_allowed` if the term is not in `allowed_terms` |
| `POST /v1/loan-applications` | as before; `422 {error: "amount_above_limit", limit}` when amount > the borrower's current limit; `403 {error: "borrowing_frozen"}` when frozen |
| `GET /v1/borrowers/{id}/borrowing-limit` | admin, auditor → `BorrowingLimit` + `history: LimitChange[]` (newest first) |
| `POST /v1/borrowers/{id}/borrowing-limit/adjustments` | admin + `{limit, reason}` (reason 5–500 chars) + Idempotency-Key → `BorrowingLimit`; limit must be ≥ 0 and ≤ the highest product maximum; audited |
| `GET /v1/limit-policies` | admin, auditor → `LimitPolicyView[]` (all versions) |
| `POST /v1/limit-policies` | admin + `LimitPolicyTerms` + Idempotency-Key → draft `LimitPolicyView` |
| `PATCH /v1/limit-policies/{version}` | admin (author) edits a draft |
| `POST /v1/limit-policies/{version}/publication` | an admin who is not the author + Idempotency-Key → published (previous published version retired) |
| Product publication | `422 {error: "rate_above_cap", cap}` when `monthly_interest_rate` > `INTEREST_CAP_MONTHLY` (backend env, default `2.8`) |
| Product draft, revision and publication | `422 {error: "fee_above_limit", detail}` when a fixed fee is not below `min_amount`, a percentage fee or all percentage fees together exceed 30%, or the fees on `min_amount` would take the whole amount (ADR 0025; a sanity limit, not approved fee policy) |
| Product draft, revision and publication | `422 {error: "term_too_short", minimum, term_unit, detail}` when an allowed term gives less than 61 days to repay in full: day terms below 61, month terms below 3 (week terms below 9 if a week unit is added). Owner decision 2026-11-15 for the Google Play Personal Loan policy (ADR 0026). Stored versions still load; publication re-checks them |

Draft seed policy (placeholder, needs client approval): levels UGX 100,000 · 200,000 · 400,000 · 700,000 · 1,000,000 · 2,000,000;
start level 1; promote one level per on-time full repayment; `default_after_days` 30. Seed products (placeholders): "Quick loan"
(day, allowed_terms [61, 75, 90], single, 2.5%/month, UGX 50,000–2,000,000) and "Personal loan" (month, [3..12], monthly_instalments); every term gives at least 61 days to repay (ADR 0026).

## Borrower phone sign-in (ADR 0009)

`POST /v1/auth/phone/status` takes `{id_token}` and returns `{pin_set: boolean}`. `POST /v1/auth/phone` takes `{id_token: string, pin: string, referral_code?: string}`: a new number chooses its 4-digit PIN here; a known number must give it (`401 invalid_pin`; the fifth wrong PIN in a row gives `429 pin_locked` for 15 minutes). `POST /v1/auth/phone/reset-pin` takes `{id_token, pin, national_id?}` and returns `Session`, signing out other devices; `national_id` must match once one is on file (`422 identity_mismatch`), and an unknown number gets `404 phone_not_registered`. `PUT /v1/me/credit-profile` (borrower session) stores self-declared questionnaire answers and returns `Me` with `credit_profile_completed: true`; no credit rule reads them. Since 2026-11-22 `in_school`, `job_role`, `job_years` and `family_relationship` are optional (the phone app's Q1–Q3 and family contact no longer ask them) and `dependants` also accepts `1_2` and `3_4`. `POST /v1/me/marketing` (borrower session) takes `{subscribed: boolean}` and returns `Me`, which gains `marketing_opt_in: boolean`; `POST /v1/auth/phone` also accepts `marketing_opt_in` for a new account. `POST /v1/me/pin` (borrower session) takes `{current_pin, new_pin}` and returns `204`; a wrong current PIN counts toward the same lock. `referral_code` is optional and kept only on a new account: it must match an active borrower's server-generated invite code (like `LW-7K4M9P`; hyphen optional, case-insensitive) or sign-up is rejected with `422 invalid_referral_code`. `GET /v1/me/referrals` (borrower session) returns `Referrals` `{invite_code: string | null, signed_up: number, verified: number, friends: {phone, joined_at, stage}[]}`: a borrower's `invite_code` is their unique, cryptographically random opaque code (`LW-XXXXXX`), never their phone number; a friend counts when their `referral_code` matches that `invite_code`, `phone` is masked (`0772•••456`) and `stage` is `signed_up` or `verified`; at most 200 newest friends are listed, the borrower is never counted as their own friend, and nothing pays or promises a reward. `id_token` (1–8192 chars) is a Firebase ID token from an SMS sign-in at most five
minutes old, and returns `200 Session`. The first proof for a number creates a borrower account with no email.
Errors: `422 invalid_phone_token` (bad proof or a number outside Uganda mobile), `403 account_disabled`,
`503 phone_not_configured`. `Me` gains `phone_number: string | null`, the number the borrower signs in with.

## Borrower phone ownership verification

`PhoneVerification = {phone_number: string | null, verified_at: string | null}`.
The number is E.164 with a leading `+`; timestamp is UTC ISO 8601. Both are null before
verification. This is phone ownership only, not KYC, MFA, phone-only login, mobile-money
ownership or a lending eligibility rule.

| Endpoint | Contract |
|---|---|
| `GET /v1/me/phone-verification` | Authenticated borrower; returns own `PhoneVerification`. |
| `POST /v1/me/phone-verification` | Authenticated borrower; `{id_token: string}` (1–8192 chars); returns `PhoneVerification`. |

The server verifies the Firebase ID token signature, configured project audience/issuer,
expiry, phone provider and authentication age (at most five minutes). The proven phone must
match the borrower's existing onboarding number. Client flags or unverified numbers are never
accepted as proof. Account state and audit entry commit together. Changing the onboarding
number clears verification; repeating verification has no financial effect.

Errors: `401 authentication_required` for no valid lending session, `403 account_required`
for staff, `503 phone_not_configured` when Firebase is disabled, `422 invalid_phone_token`
for an invalid/stale Firebase proof, and domain validation `422` for absent onboarding or a
mismatched phone. No Firebase token is retained in the account record.

## Borrower data integrity (ADR 0022)

- One National ID, one borrower account: see `PUT /v1/me/identity` (`409 nin_in_use`).
- An email account must verify its phone (`POST /v1/me/phone-verification`) before
  `POST /v1/loan-applications`: `409 {error: "phone_not_verified"}`. Loans are paid only to the
  sign-in phone or the verified phone.
- Text a person types (names, addresses, questionnaire answers, support tickets and messages,
  data-request details, the loan purpose) is NFC-normalised; control and format characters
  (including NUL) are refused with `422` naming the field. Single-line text has whitespace
  collapsed; messages and details keep line breaks.
- Error codes added: `invalid_request` (422), `nin_in_use` (409), `nin_gender_mismatch` (422),
  `profile_locked` (409), `payout_number_mismatch` (422), `unknown_district` (422),
  `duplicate_document` (422), `phone_not_verified` (409), and `file_too_large` (413) now also
  from the upload size limit.
- Notifications use only a verified email address.

## Payment methods (ADR 0015)

`PaymentMethod = {id: string, kind: "mobile_money", msisdn: string, network: "MTN" | "AIRTEL",
label: string | null, primary: boolean, payouts: boolean, created_at: string | null}`. `msisdn`
is `+256XXXXXXXXX`. Borrower session only: no session `401`, staff `403 account_required`.

| Endpoint | Contract |
|---|---|
| `GET /v1/me/payment-methods` | `200 PaymentMethod[]`: the primary number first, then added numbers oldest first. |
| `POST /v1/me/payment-methods` | `{kind: "mobile_money", msisdn: string, label?: string \| null}` (label at most 40 characters) → `201 PaymentMethod`. |
| `DELETE /v1/me/payment-methods/{id}` | `204`. `primary` is `409`; an unknown id or another borrower's is `404`. |

The primary method is the SMS-proven sign-in number (the onboarding mobile money number for an
account without one), with `id: "primary"`, `primary: true`, `payouts: true` and
`created_at: null`; its `network` is `null` in the rare case it is on neither network. An account
with neither number lists no primary. Loans are paid out only to it. Added numbers have `primary: false` and
`payouts: false`: they are for repaying (`pay_from` below). `msisdn` accepts `07XXXXXXXX`,
`2567XXXXXXXX` or `+2567XXXXXXXX`; the network comes from the prefix after `+256` (MTN 76, 77,
78, 79, 39; Airtel 70, 74, 75). Another network or a malformed number is `422`; a number the
borrower already has (including the primary) is `409`; a sixth added number is `409`. Adds and
removes are written to the identity audit log (`payment_method_added`,
`payment_method_removed`, with the number masked). Cards are not supported yet.

## Loans (servicing, ADR 0010)

A loan opens from an accepted offer and has the same id as its application. Amounts are decimal
strings in `currency`.

- `GET /v1/me/loans` (borrower session) returns `Loan[]`, newest first. Reading it also opens loans
  for newly accepted offers and checks payments still waiting on the provider.
- `GET /v1/me/loans/{id}` returns one `Loan`; another borrower's id is `404`.
- `POST /v1/me/loans/{id}/repayments` (borrower session, `Idempotency-Key`) takes `{amount,
  pay_from?}` and returns the `Loan`. The provider asks the payer to approve; only a confirmed
  payment lowers `balance`. A second request while one waits is `409`; more than the balance is
  `422`. Less than UGX 500 is `422 {error: "repayment_below_minimum", minimum: "500"}` unless it
  pays the whole balance (ADR 0025). `pay_from` (ADR 0015) is any MTN or Airtel Uganda number typed as `07XXXXXXXX`,
  `2567XXXXXXXX` or `+2567XXXXXXXX`; the collection goes there instead of to `pay_to`. Another
  network or a malformed number is `422` ("only MTN and Airtel mobile money numbers are
  supported"). `pay_from` is part of the idempotency fingerprint.
- Card repayments (ADR 0017): send `{amount, method: "card"}` (`method` defaults to
  `"mobile_money"`; `pay_from` with `"card"` is `422`). The answer is the `Loan`; the new payment
  has `method: "card"`, `status: "pending"`, `pay_from: null` and `checkout_url`, the provider's
  hosted card page. Open it in an in-app browser, then poll `GET /v1/me/loans/{id}`: the payment
  becomes `succeeded` (balance lowered), or `failed` if declined, if the provider reports a
  different amount or currency, or if it is unpaid 30 minutes after it was made. If no checkout
  page can be made, the answer is `502` `{error: "card_checkout_unavailable", detail}` and
  nothing was paid; the attempt shows as `unknown` (provider timeout, settled later) or `failed`.
  `method` is part of the idempotency fingerprint; a replayed key returns the same checkout.
- `GET /v1/payments/card/return?tx_ref=&status=` (public, no session) is where the hosted page
  sends the browser back. It asks the provider about `tx_ref` at once (the `status` in the link
  is ignored) and answers a small HTML page: "Payment received. You can return to the LendWise
  app." or "Payment not completed. Return to the app to try again." The app does not need it.
- Each `Loan.payments[]` item is `{id, kind: "payout" | "repayment", method: "mobile_money" |
  "card", amount, status, created_at, updated_at, pay_from: string | null, checkout_url: string |
  null}`. `pay_from` is the `+256...` number a mobile money repayment was collected from (the
  loan's `pay_to` when none was chosen); `null` for payouts and card payments. `checkout_url` is
  set on card payments only.
- Development app only: `GET /dev/card-checkout/{reference}` is a test checkout page (the fake
  card provider's `checkout_url`) with "Pay with test card" and "Decline"; `POST` with form field
  `outcome=success|decline` settles it and redirects to the return page. No card is charged.
  The production app never serves it.
- `GET /v1/loans?status=&borrower_id=&limit=` (admin, auditor)
  lists loans, newest first (`limit` 1-200, default 100).
- `POST /v1/loans/{id}/payout` (admin) sends a held payout, or retries a failed one with a
  new reference. `422` while payouts are switched off, `409` for a loan already paid out.

### Staff reads of the loan book (added 2026-11-11)

Readers: admin, auditor. Anyone else (borrowers included) gets
`403`; no session `401`. Mobile money numbers in staff responses (`pay_to`, `msisdn`) show only
their last three digits, e.g. `**********456`, unless the reader has the `admin` role. These
reads never call the provider. Offset pages are `{items, next_offset: number | null}`
(`limit` 1-200, `offset` ≥ 0).

- `GET /v1/loans/{id}` → `LoanDetail` `{loan: Loan, payments: StaffPayment[], journal:
  JournalEntry[]}`; unknown id `404`.
- `GET /v1/payments?status=&kind=&limit=&offset=` → offset page of `StaffPayment` `{id, loan_id,
  borrower_id, kind: "payout" | "repayment", amount, currency, status, msisdn, created_at,
  updated_at, method: "mobile_money" | "card", reason: string | null}` across all loans, newest
  first. `msisdn` is empty for card payments. `reason` says why a payment failed when we know
  more than "failed" (`"checkout expired"`, `"checkout refused"`, `"card payments unavailable"`,
  or `"amount mismatch"`: the provider reported a different amount or currency, nothing was
  credited and a `RepaymentFlagged` event was recorded for staff). Unknown `status` or `kind` is
  `422`.
- `GET /v1/collections?limit=&offset=` → offset page of `CollectionItem` `{loan_id, borrower_id,
  currency, days_overdue, bucket: "1-7" | "8-30" | "31+", amount_overdue, balance, next_due_date,
  next_due_amount, pay_to}`: active loans with `days_overdue > 0`, most days overdue first.
- `GET /v1/portfolio` → `Portfolio` `{as_of, loan_count, loans_by_status: {status: count},
  currencies: {currency, disbursed_total, outstanding_balance, repaid_total, overdue_amount,
  overdue_count, buckets: {bucket, count, amount}[]}[]}`. `disbursed_total` is the amount sent
  on loans that were paid out; `outstanding_balance` and `overdue_amount` cover active loans.
- `POST /v1/loans/{id}/payments/{payment_id}/reconcile` (admin only) asks the provider again
  about the loan's open payments and records any final answer; returns `LoanDetail`. It never
  sends a new reference: one the provider never saw is resent under the same reference, so money
  cannot move twice. Unknown loan or payment `404`.

`JournalEntry` is `{id, posted_at, memo, currency, lines: {account, debit, credit}[]}`; debits
equal credits in every entry.

## Customers and audit log (staff, added 2026-11-11)

Responses carry `Cache-Control: no-store`. NINs show only their last four characters to every
role; phone numbers show their last three digits unless the reader has the `admin` role.

- `GET /v1/customers?query=&cursor=&limit=` (admin, auditor)
  → `Page<CustomerSummary>` `{id, full_name, phone, identity_status, created_at}`: borrower
  accounts only, newest first (`limit` 1-100, default 20). `query` (≤100 characters) matches part
  of the name or email, part of a phone number when it has 3+ digits (`0772...`, `256...` and
  `+256...` all work), or the end of the NIN when it has 4+ letters/digits including a digit.
  A bad `cursor` is `422`.
- `GET /v1/customers/{id}` (same readers) → `Customer` (Customer 360): `{id, full_name, email,
  sign_in_phone, mobile_money_number, active, created_at, last_sign_in_at,
  onboarding_completed_at, profile, identity: {status, nin_masked, card_number_masked,
  submitted_at, decided_at, decided_by, reason_code}, identity_history: AuditLogEntry[],
  consents: {kind, granted, recorded_at, notice_version}[], marketing_opt_in, invite_code,
  referral_code_used, referred: {id, phone, joined_at}[], avatar_version}`. Staff accounts and
  unknown ids `404`. The admin console reads the customer's loans with `GET /v1/loans?borrower_id=`.
- `GET /v1/customers/{id}/avatar` (same readers and admin) → the borrower's profile photo, see
  "Profile photo" below.
- `GET /v1/audit-log?account_id=&cursor=&limit=` (admin, auditor) →
  `Page<AuditLogEntry>` `{id, occurred_at, actor_id, action, account_id, detail}`, newest first
  (`limit` 1-100, default 50). Covers identity and staff-account actions. A non-UUID
  `account_id` or bad `cursor` is `422`.
- `PUT /v1/customers/{id}/activation-follow-up` (admin) with `{outcome: "contacted" |
  "no_answer" | "needs_help" | "declined"}` → `ActivationFollowUp` `{customer_id, outcome,
  recorded_at, recorded_by}` (added 2026-12-05). Records how an activation call to a borrower
  who has not asked for a loan went; it is written to the audit log as `activation.follow_up`
  and never changes the account. Unknown outcomes `422`; staff accounts and unknown ids `404`.
- `GET /v1/customers/activation-follow-ups` (admin, auditor) → `{items: ActivationFollowUp[]}`,
  the latest outcome per borrower, newest first.

`Loan` is `{id, borrower_id, product_id, status: "awaiting_payout" | "payout_failed" | "active" |
"repaid", currency, principal, amount_received, fees, total_interest, total_repayable, paid,
balance, payout_status, pay_to, next_due_date, next_due_amount, amount_overdue, days_overdue,
accepted_at, activated_at, closed_at, instalments: {number, due_date, amount, status: "paid" |
"due" | "overdue"}[], payments: {id, kind: "payout" | "repayment", amount, status: "held" |
"pending" | "succeeded" | "failed" | "unknown", created_at, updated_at}[]}`. No late charges are
applied.

## Profile photo (ADR 0021)

A picture the borrower chooses for their account. It is **not** ID evidence (that is the identity
`profile_photo` document) and staff see it labelled "Profile photo (chosen by borrower, not
verified)". Stored encrypted like ID documents, as a metadata-free 512x512 JPEG.

| Endpoint | Rule |
|---|---|
| `PUT /v1/me/avatar` | borrower, `multipart/form-data` with `file` (JPEG, PNG or WebP by magic bytes, ≤ 5 MB, ≤ 40 MP, ≥ 128 px on the short side) → `200 {version, updated_at, width, height}`. Re-encoded (EXIF/GPS stripped), centre-cropped square, 512x512 JPEG q85. Replaces the earlier photo and bumps `version`. `413 {error: "file_too_large"}`, `415 {error: "unsupported_image"}`, `422 {error: "image_too_small"}`; staff or development callers without an account `403 {error: "account_required"}` |
| `GET /v1/me/avatar` | borrower → `image/jpeg` with `Cache-Control: private, no-cache`, `ETag: "v<version>"`, `X-Content-Type-Options: nosniff`; a matching `If-None-Match` → `304`; `404` when there is none |
| `DELETE /v1/me/avatar` | borrower → `204` (also when there is none) |
| `GET /v1/customers/{id}/avatar` | admin, auditor → as `GET /v1/me/avatar`; staff accounts, unknown ids and borrowers without a photo `404`. Views are not audited |

`Me` and `Customer` gain `avatar_version: int | null` (null when there is no photo); apps fetch
the image again when it changes. Uploads and deletes are recorded in the audit log as
`account.avatar_updated` (detail `version`, `sha256`) and `account.avatar_removed`.

## Notifications (ADR 0012)

Borrower routes need a borrower session and only ever see the caller's own data; another
borrower's notification id is `404`.

- `GET /v1/me/notifications?cursor=&limit=` (limit 1-100, default 20) returns
  `{items: Notification[], next_cursor: string | null, unread_count}`, newest first. Pass
  `next_cursor` back as `cursor` for the next page. A malformed cursor is `422`.
- `POST /v1/me/notifications/{id}/read` marks one read: `204`. Reading it again keeps the first
  `read_at`.
- `POST /v1/me/notifications/read-all`: `204`.
- `POST /v1/me/devices` takes `{token, platform: "android" | "ios" | "web"}` and registers (or
  moves to this borrower) a push token: `204`.
- `DELETE /v1/me/devices/{token}` forgets the caller's token: `204` (also when it is unknown).
- `GET /v1/me/notification-preferences` returns `{push, sms, email, marketing}` (booleans; all
  channels on by default). `PUT` takes `{push, sms, email}` and returns all four; a `marketing`
  field is still accepted from older apps but ignored (ADR 0022). `marketing` is the identity
  marketing consent (also `marketing_opt_in` on `/v1/me`), changed only by
  `POST /v1/me/marketing`, which also records the marketing consent with its notice version.
  Money movement SMS (money sent, payout problem, repayment received, loan repaid) is sent even
  with `sms: false`.
- `GET /v1/notifications/log?borrower_id=&kind=&cursor=&limit=` (admin,
  auditor) returns `{items: NotificationDelivery[], next_cursor}`, newest first; `kind`
  narrows it, e.g. `staff_message`.
- `POST /v1/notifications/messages` (admin, Idempotency-Key; added 2026-12-05) with
  `{borrower_ids: string[1..500], channel: "sms" | "push", title, text, purpose: "service" |
  "promotion"}` sends a message staff typed. SMS: `text` 1-459 characters, to the sign-in
  phone. Push: `title` 1-65 and `text` 1-240, to every registered device, respecting the push
  toggle. A promotion reaches only borrowers with marketing consent. Returns `201`
  `{items: NotificationDelivery[], sent, failed, skipped: {borrower_id, reason}[]}` where
  `reason` is `not_found`, `no_phone`, `no_app`, `push_turned_off`, `no_marketing_consent` or
  `already_sent` (same key and borrower again). Each message is logged with kind
  `staff_message` and detail `"title\nbody"` (push) or the SMS text. A channel that is not set
  up on the server is `409`; bad content or more than 500 recipients `422`.

`Notification` is `{id, kind, title, body, data: {route, kind, loan_id?, application_id?,
ticket_id?}, created_at, read_at: string | null}`. `data.route` is the app screen to open, for
example `/loans/{loan_id}`, `/applications/{application_id}`, `/verify`,
`/home`, `/account/level`, `/account/invite` or `/help/chat` (`ticket_id` stays in `data`). Push messages carry the same `data` plus `notification_id`.
`kind` is one of `identity_verified`, `identity_rejected`, `application_received`,
`loan_approved`, `application_rejected`, `offer_expiring`, `money_sent`, `payout_failed`,
`repayment_due_3d`, `repayment_due_today`, `repayment_overdue`, `repayment_received`,
`loan_repaid`, `limit_increased`, `referral_joined`, `support_reply` (title "LendWise support
replied", body the first 100 characters of the reply).

`NotificationDelivery` is `{borrower_id, kind, channel: "push" | "sms" | "email", status:
"sending" | "sent" | "failed" | "skipped", detail, sent_at}`. `detail` names why a channel was
skipped (`turned_off`, `no_marketing_consent`, `no_device`, `channel_off`) and never holds
message text or contact details.

### Scheduled jobs (internal)

`POST /internal/jobs/run` with header `X-Jobs-Secret: <JOBS_SECRET>` runs offer expiry, loan
payouts and repayment checks, the notification relay and reminders, and returns counts
`{offers_expired, loans_opened, payments_updated, notified, reminders, failed: string[]}`.
`404` while `JOBS_SECRET` is unset; `401` for a missing or wrong secret. Not for apps.

## Data-rights requests (privacy, ADR 0013)

Borrowers exercise their rights under the Data Protection and Privacy Act 2019. The company
answers within 30 days (`due_at`). Wording and deadlines are DRAFT until counsel confirms them
(docs/legal/README.md). Responses carry `Cache-Control: no-store`.

- `POST /v1/me/data-requests` (borrower session; `Idempotency-Key` optional, 8–128 chars) takes
  `{kind: "access" | "deletion" | "correction" | "withdraw_consent", details?: string ≤ 1000}` and
  returns `201 DataRequest` with `status: "received"`. One open request per kind: a second is
  `409 {error: "data_request_open", request_id}`. Reusing a key with a different body is
  `409 idempotency_conflict`; the same body replays the first response.
- `GET /v1/me/data-requests` (borrower session) returns the borrower's `DataRequest[]`, newest
  first.
- `GET /v1/data-requests?status=&limit=` (admin, auditor) returns
  `StaffDataRequest[]`, soonest due first. `status` is `received`, `completed` or `refused`
  (`422` otherwise).
- `POST /v1/data-requests/{id}/decision` (admin; `Idempotency-Key` required: the
  same key and body replays the first answer, another body is `409 idempotency_conflict`) takes `{outcome: "completed" |
  "refused", note: string 1–1000}` (the note is shown to the borrower) and returns the
  `StaffDataRequest`. A decided request is `409`; an unknown id is `404`. Each submission and
  decision is written to an append-only audit log in the same transaction.

`DataRequest` is `{id, kind, status: "received" | "completed" | "refused", details, created_at,
due_at, decided_at, note, retention_notice}`. `retention_notice` is set only for `deletion`: it
explains that loan records are kept for the legal retention period. `StaffDataRequest` adds
`borrower_id`, `decided_by` and `overdue` (open and past `due_at`). Recording a decision does
not itself export, correct or delete data; staff do that work and then record the outcome.

## Support tickets (ADR 0016)

Borrowers ask for help and chat with the team. Borrower routes need a borrower session and only
ever see the caller's own tickets: another borrower's ticket or an unknown id is `404`. Responses
carry `Cache-Control: no-store`. The app polls for new messages every few seconds for now; push
or websocket delivery of messages is later work.

- `POST /v1/me/support/tickets` (`Idempotency-Key` optional, 8–128 chars) takes `{category:
  "loan" | "repayment" | "payout" | "account" | "id_check" | "other", subject: string 3–80,
  message: string 1–2000}` (both trimmed first) and returns `201 Ticket` with `status: "open"`.
  The thread starts with the borrower's message and then a `system` message: "Thanks, we have
  your request. Our team usually replies within a few hours." At most three tickets that are
  not closed: a fourth is `409 {error: "support_ticket_limit", limit: 3}`. Reusing a key with a
  different body is `409 idempotency_conflict`; the same body replays the first response.
- `GET /v1/me/support/tickets` returns `{items: Ticket[]}`, most recent activity first.
- `GET /v1/me/support/tickets/{id}` returns `TicketDetail` and marks staff messages read
  (`unread_count` becomes `0`).
- `POST /v1/me/support/tickets/{id}/messages` (`Idempotency-Key` required) takes `{body: string
  1–2000}` (trimmed) and returns `201 SupportMessage`. The same key and body replays the first
  message; the same key with another body is `409 idempotency_conflict`. The ticket becomes `open`. A closed ticket is
  `409 {error: "support_ticket_closed"}`.
- `POST /v1/me/support/tickets/{id}/close` returns the `Ticket` with `status: "closed"` (closing
  a closed ticket changes nothing).
- `GET /v1/support/tickets?status=&cursor=&limit=` (admin, auditor; limit 1–100, default 20) returns `{items: StaffTicket[], next_cursor}`, most
  recent activity first. Pass `next_cursor` back as `cursor` for the next page. `status` is
  `open`, `answered` or `closed` (`422` otherwise); a malformed cursor is `422`.
- `GET /v1/support/tickets/{id}` (same roles) returns `StaffTicketDetail`. When a responder reads
  it, the borrower's messages are marked read for staff; an auditor's read changes nothing.
- `POST /v1/support/tickets/{id}/messages` (admin;
  `Idempotency-Key` required, replays as above) takes `{body: string 1–2000}` and returns `201 SupportMessage` with `author: "staff"` and
  `author_name` the staff member's display name, or "LendWise support" without one. The ticket
  becomes `answered`; a closed ticket is `409 support_ticket_closed`. The borrower gets a
  `support_reply` notification (see Notifications).
- `POST /v1/support/tickets/{id}/status` (same roles; `Idempotency-Key` required) takes `{status: "open" | "answered" |
  "closed"}` and returns the `StaffTicket`. Staff replies and status changes are written to an
  append-only audit log in the same transaction.

`Ticket` is `{id, reference: "LW-XXXXXX" (six uppercase letters or digits), category, subject,
status: "open" | "answered" | "closed", created_at, updated_at, last_message: {author, body (first
120 characters), created_at} | null, unread_count}`. `unread_count` is the staff messages the
borrower has not read. `TicketDetail` adds `messages: SupportMessage[]`, oldest first.
`SupportMessage` is `{id, author: "borrower" | "staff" | "system", author_name: string | null,
body, created_at}`. `StaffTicket` adds `borrower_id` and `staff_unread_count` (borrower messages
staff have not read); `StaffTicketDetail` adds `messages` too.

### AI help assistant

`POST /v1/me/assistant/messages` and `GET /v1/me/assistant/conversations/{id}` (borrower session)
answer questions strictly from `backend/config/knowledge/` using Groq/LangGraph (with deterministic
fallback) and return suggested next actions scoped to active Flutter routes. When `DATABASE_URL` is
set, conversations persist in `support.assistant_conversations` (migration `0030`).
