# ADR 0022: Borrower data integrity (one person, one account; clean input; one error shape)

- Status: Proposed
- Date: 2026-11-14

## Context

An audit of the borrower data paths found that:

- one National ID could sit behind several borrower accounts, so one person could hold several
  loans at once and dodge a credit freeze by opening another account;
- a borrower could change their name and payout number through `POST /v1/me/onboarding` after
  staff had verified their identity, and nothing recorded the change;
- the onboarding payout number was only checked against a loose pattern (any `2567…`), and an
  email account's payout number was never proven;
- the NIN's sex letter (`CM` / `CF`) was not compared with the declared gender;
- free text reached the database without Unicode normalisation; a NUL character made
  PostgreSQL fail with a 500;
- the notification contact used an unverified email from the credit questionnaire;
- request validation errors had a different shape (`{detail: [...]}`) from every other error;
- a marketing toggle changed `marketing_opt_in` but not the marketing `Consent` record, and a
  new privacy-notice version was never re-recorded;
- district and nationality were free text;
- the same image could be uploaded as ID front, ID back and selfie; PDFs were served inline;
  upload bodies had no size limit before parsing; selfies were optional in production.

## Decision

1. **One National ID, one borrower account.** A partial unique index on `upper(nin)` and one on
   `card_number` cover identities that are `pending` or `verified` (migration 0022).
   `PUT /v1/me/identity` and `POST /v1/me/identity/submission` answer
   `409 {error: "nin_in_use"}` with the plain message "This National ID is already linked to
   another LendWise account. Contact support." and write an `identity.nin_in_use` audit entry
   (with the other account id) that staff see in the audit log. Because only a `pending` or
   `verified` identity may apply for a loan, the one-loan-at-a-time rule (ADR 0018) and credit
   freezes (ADR 0007), which stay keyed on the account id, now also hold per National ID. The
   ports between contexts do not change.
2. **The profile locks with the identity.** While the identity is `pending` or `verified`,
   `POST /v1/me/onboarding` may not change `full_name` or `mobile_money_number`
   (`409 {error: "profile_locked"}`); other profile answers may still change. Every change to an
   existing onboarding writes an `onboarding_changed` audit entry naming the changed fields
   (never the values).
3. **The payout number is a real MTN or Airtel number the borrower proved.** Onboarding parses
   `mobile_money_number` with the shared `normalise_mobile_money_number` (accepts `07…`,
   `256…`, `+256…`; MTN and Airtel only; stored as `2567…` as before). A phone sign-in account
   must use the number it signs in with (`422 {error: "payout_number_mismatch"}`). An email
   account needs a verified phone (`POST /v1/me/phone-verification`) before it may apply
   (`409 {error: "phone_not_verified"}`), and servicing pays out only to the sign-in phone or
   the verified phone. `Loan.open` and every `PaymentAttempt` re-check the number. Checking the
   registered name of a mobile money number with the provider is out of scope.
4. **NIN and gender agree.** The second letter of the NIN (`M`/`F`) must match the declared
   gender (`422 {error: "nin_gender_mismatch"}`), checked on whichever of the two is saved
   second. Birth-year digits are not checked (the encoding is unconfirmed).
5. **Clean text everywhere.** `lending.shared.domain.text.clean_text` NFC-normalises text,
   rejects control and format characters (Unicode `Cc`/`Cf`, including NUL; free text keeps line
   breaks and the emoji joiner U+200D), and collapses whitespace. `clean_person_name` also allows
   only letters (accented too), spaces, apostrophes, hyphens and dots. Names, addresses,
   questionnaire text, support tickets, data-request details and the loan purpose use them.
   Shared domain code is standard library only, so every context may use it.
6. **Notifications use only a verified email.**
7. **One error shape.** Every error body is `{error, detail}`. Schema validation errors become
   `422 {error: "invalid_request", detail, fields: [{field, message}]}`, with dotted field paths
   and plain messages that never echo the input. Domain errors that know their field add the
   same `fields` list.
8. **Consents follow the notice.** Onboarding re-records a consent when its notice version
   changed. `POST /v1/me/marketing` updates the marketing `Consent` too.
   `PUT /v1/me/notification-preferences` ignores `marketing` (optional, kept for older apps);
   marketing changes only through `/v1/me/marketing`.
9. **District and nationality are closed lists.** `district` must be one of
   `config/uganda_districts.json` (generated from the mobile app's list; compared upper-case and
   stored upper-case). `nationality` must be `Ugandan` (the only value the app sends; `UG` is
   accepted and stored as `Ugandan`): only citizens hold a `CM`/`CF` National ID, which KYC
   requires. Supporting other nationalities needs another ID document and a new ADR.
10. **One NIN rule.** `lending.shared.domain.national_id` holds the NIN and card-number patterns;
    identity and origination both use it. The questionnaire's own-number check also compares the
    onboarding mobile money number.
11. **Uploads.** One identity may not hold the same image twice among `id_front`, `id_back` and
    `selfie` (`422 {error: "duplicate_document"}`). Staff PDF downloads are served as
    attachments with `Content-Security-Policy: sandbox`. Upload routes refuse bodies over 6 MB
    before parsing (`413 {error: "file_too_large"}`). Production requires a selfie unless
    `KYC_REQUIRE_SELFIE=false` is set.

The database already had `CHECK` constraints for the NIN and card number patterns (migration
0004); they stay.

## Consequences

- A borrower whose National ID is already on another account must contact support. Staff
  resolve it by rejecting one identity (which frees the NIN).
- Email accounts cannot borrow until they verify their phone. The mobile app signs in by phone,
  so this affects only portal accounts.
- Clients must read `fields` for schema errors instead of the FastAPI `detail` array.
- Existing rows are not rewritten; the new rules apply on the next write. If existing data
  holds duplicate pending/verified NINs, migration 0022 fails and names them; staff resolve the
  duplicates first.
