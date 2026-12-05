# 0036. Staff have profile photos too

Date: 2026-12-05
Status: accepted

## Context

ADR 0021 gave borrowers a profile photo stored on the server and limited `/v1/me/avatar` to
borrower accounts. Staff now edit their own name and password from the console settings, and
asked to set a photo as well, so colleagues recognise each other in the console.

## Decision

- `PUT`, `GET` and `DELETE /v1/me/avatar` accept any signed-in account with a real account
  record: borrowers and staff (admin, auditor). Dev-header actors without an account are still
  refused with `403 account_required`.
- Everything else in ADR 0021 is unchanged: same size and type rules, 512 px square JPEG,
  encrypted at rest, uploads and removals audited, `private, no-cache` with a version ETag.
- A staff photo is never shown to borrowers. It is not identity evidence.

## Consequences

- The console shows the signed-in staff member's photo in the header and on My profile, using
  `avatar_version` from `/v1/me` to bust the browser cache.
- No new tables or migrations.
