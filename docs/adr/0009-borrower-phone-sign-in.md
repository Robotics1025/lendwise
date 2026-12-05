# ADR 0009: Borrowers sign in with a phone number, SMS code and PIN

Status: accepted, 2026-11-08

## Context

Borrowers signed up with email and password or with Google. The people this product serves think
of their phone number as their identity, and mobile money already ties them to it. The product
owner asked for a sign-up that is only: phone number, SMS code, location check, home.

## Decision

1. A borrower signs up and signs in the same way: an SMS code proven through Firebase Phone
   Authentication, then a 4-digit PIN, exchanged at `POST /v1/auth/phone` for a 30-day backend
   session. The first proof for a number chooses the PIN and creates the account. Five wrong
   PINs in a row lock PIN entry for 15 minutes. A forgotten PIN is reset with a fresh SMS proof
   plus the National ID number once one is on file.
2. `identity.accounts.login_phone` (unique) holds that number. `email` becomes optional for these
   accounts. `phone_verified_number` keeps its separate meaning: proof of the mobile money number.
3. Only Uganda mobile numbers (`+2567XXXXXXXX`) are accepted.
4. Profile, consents and identity documents are collected after sign-up, when the borrower starts
   account setup from the home page. Credit rules still need them before any application.
5. The location check runs on the device only. Nothing is sent to or stored by the backend.
6. Staff keep email and password. The backend's email and Google borrower endpoints stay until
   the clients that used them are retired; no borrower screen links to them.

## Consequences

- A recycled SIM number reaches the previous holder's account only through a PIN reset, and only
  while no National ID is on file. Review this before live lending.
- Every new sign-in costs one SMS. Sessions last 30 days and slide with use.
- Accounts created with email cannot be reached from the new sign-in screens. No migration exists.
- The location check is a convenience, not a control: it can be denied or spoofed.
