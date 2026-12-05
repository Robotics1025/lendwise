# 0034. Sign-in codes texted through Africa's Talking

Date: 2026-12-03
Status: accepted

## Context

Borrowers prove their phone number with a 6-digit SMS code. Until now Firebase phone
authentication sent and checked that code. The client has an Africa's Talking account for
Uganda SMS and wants sign-in codes to go out through it: one SMS provider, a Ugandan bill,
and later the client's own sender name.

## Decision

- The API texts the code itself: `POST /v1/auth/phone/code {phone}` sends it, and
  `POST /v1/auth/phone/code/verify {phone, code}` returns a short-lived signed phone token.
  `/v1/auth/phone`, `/status`, `/reset-pin` and `/me/phone-verification` accept that token
  exactly like a Firebase phone ID token, so the PIN and account rules do not change.
- Only an HMAC of each code is stored (`identity.phone_codes`). A code lives 5 minutes,
  allows 5 tries and works once. Tokens live 15 minutes and are signed with
  `PHONE_CODE_SECRET`.
- Limits against SMS-bill abuse: one code per number every 30 seconds, 5 per number an
  hour, and `PHONE_CODES_PER_HOUR` (default 300) across the server.
- `PHONE_TEST_CODES` lists test numbers with fixed codes; they are never texted.
- Firebase tokens are still accepted, and the app falls back to Firebase while the server
  answers `sms_unavailable` (no provider configured), so turning the provider on or off
  needs no app release.
- Development may only use the Africa's Talking sandbox.

## Consequences

- Android no longer reads the code automatically for server-sent codes; borrowers type it.
- The Africa's Talking wallet must be kept topped up. When Africa's Talking refuses a
  message (an empty wallet, for example) the server answers `sms_unavailable` and the app
  falls back to Firebase.
- Messages use Africa's Talking's shared sender until a sender name is approved.
