# ADR 0006: Identity verification with ID documents and a pluggable verifier

- Status: Proposed
- Date: 2026-10-24

## Context

Ugandan lenders identify borrowers by the National Identification Number (NIN) under the Anti-Money
Laundering Act 2013 and the Registration of Persons Act 2015, and pay out only to a mobile money line
in the borrower's own name. Lenders check the NIN against NIRA directly or through a provider such
as Smile ID (NIN + card number + date of birth gives an exact, partial or no match). The client has
not yet chosen a provider or signed a contract, so automated verification is not available.

ID card photos and selfies are sensitive personal data under the Data Protection and Privacy Act 2019.

## Decision

1. Borrowers complete identity verification during onboarding: NIN, ID card number, date of birth,
   photos of the front and back of the National ID, and a selfie (optional until the client decides).
2. Verification goes through a `IdentityVerifier` port. The first adapter is **manual review**: a
   loan officer or credit manager compares the photos with the details and records `verify` or
   `reject` with a reason code. A provider adapter (Smile ID or NIRA) replaces or assists it later
   without changing the API.
3. ID images are stored through a `DocumentStore` port, encrypted at rest (Fernet, key from
   `KYC_ENCRYPTION_KEY`), re-encoded on upload to strip metadata (EXIF, GPS), never served publicly,
   and readable only by staff roles through an audited endpoint. Metadata lives in PostgreSQL.
4. A borrower may apply once identity is submitted (`pending`); an application cannot be approved
   until the borrower's identity is `verified`.
5. The NIN, date of birth and mobile money number on an application are copied by the backend from
   the borrower's verified profile, not typed again.

## Consequences

- Officers have a review queue; review time adds to time-to-decision until a provider is wired in.
- Losing `KYC_ENCRYPTION_KEY` makes stored images unreadable; it must be backed up like a database key.
- Retention and deletion periods for ID images need a client decision (docs/client-questions.md).

## Note (2026-10-29): where the ciphertext lives

Hosted containers (Cloudflare Containers, Render) have no persistent disk, so the backend gained
a second `DocumentStore` adapter: `KYC_STORAGE=postgres` keeps each image's Fernet ciphertext in
`identity.document_blobs` (migration 0008). `KYC_STORAGE=filesystem` (under `KYC_STORAGE_DIR`)
stays the development default; the production app defaults to `postgres`. Encryption, metadata
stripping and staff-only audited reads are unchanged: the database never sees a plaintext image,
and a database backup is unreadable without `KYC_ENCRYPTION_KEY`.
