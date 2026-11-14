# ADR 0021: The borrower's profile photo is stored on the server

- Status: Proposed
- Date: 2026-11-14

## Context

The mobile app let a borrower pick a profile photo, but kept it only as a file on the phone
(`avatar_path` in the app's preferences). It was lost on a new phone or a reinstall, and staff
could not see it in the console (customer profile, help-desk chat).

The identity context already has a `profile_photo` document kind (ADR 0008). It is ID evidence:
it locks once the identity is submitted, needs 600 px on the short side, and only deciding staff
may read it, each read audited. A picture the borrower changes whenever they like does not fit
those rules, and mixing the two would blur what staff can rely on as evidence.

## Decision

- A separate **avatar** belongs to the account in the identity context. It is never ID
  evidence. Staff see it labelled "Profile photo (chosen by borrower, not verified)", and it
  never appears in the identity review panel.
- Metadata lives in `identity.account_avatars` (migration 0021): `account_id` (primary key and
  foreign key to the account), `storage_key`, `sha256`, `width`, `height`, `size_bytes`,
  `version` (starts at 1, +1 on each replace) and `updated_at`.
- Bytes go through the existing `DocumentStore` wiring (Fernet-encrypted; PostgreSQL
  `identity.document_blobs` when `KYC_STORAGE=postgres`, otherwise the filesystem, in memory in
  tests) under a fresh key `<account uuid>/<uuid>` per upload. The new blob is written before the
  metadata commits; the replaced or deleted blob is discarded after the commit (and the new blob
  if the commit fails). An orphan blob is unreferenced ciphertext.
- Processing: type by magic bytes (JPEG, PNG, WebP), at most 5 MB, refused above 40 MP before
  decoding, at least 128 px on the short side. The existing Pillow sanitizer re-encodes it
  (EXIF, GPS and every other piece of metadata removed); it is then centre-cropped to a square
  and stored as a 512x512 JPEG at quality 85. Errors match ID documents: `413 file_too_large`,
  `415 unsupported_image`, `422 image_too_small`.
- Borrower API: `PUT /v1/me/avatar` (multipart `file`) -> `200 {version, updated_at, width,
  height}`; `GET /v1/me/avatar` -> `image/jpeg` with `Cache-Control: private, no-cache`,
  `ETag: "v<version>"` (a matching `If-None-Match` gets `304`) and `nosniff`, `404` when there is
  none; `DELETE /v1/me/avatar` -> `204` (also when there is none). `Me` gains
  `avatar_version: int | null` so apps know when to fetch again.
- Staff API: `GET /v1/customers/{id}/avatar` for the customer readers (loan officer, credit
  manager, operations, auditor) and admin, same headers. `Customer` gains `avatar_version`.
  Uploads and deletes are written to the identity audit log (`account.avatar_updated`,
  `account.avatar_removed`); staff views are not audited, as the picture is not ID evidence.
- Privacy: data-rights requests are fulfilled by staff by hand (ADR 0013) and no automated
  export or account deletion exists yet. The avatar is part of what staff export or delete; the
  borrower can delete it themselves at any time. When those flows are automated, they include it.
- Mobile: the picked image is limited to 1024 px and uploaded with progress; the server copy is
  cached as `avatar-<accountId>-<version>.jpg` in the app support directory, fetched again when
  `Me.avatar_version` changes and deleted on sign-out. The old `avatar_path` preference is
  removed: once, an existing local file is uploaded if the server has none, then deleted.

## Consequences

- The photo follows the borrower to a new phone and staff can recognise them in chats.
- One more small table and one blob per borrower with a photo; replaced blobs are removed.
- Staff must not treat the avatar as identity evidence; the label and its absence from the
  review panel say so.
