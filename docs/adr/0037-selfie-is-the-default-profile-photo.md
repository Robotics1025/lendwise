# 0037. The onboarding selfie is the default profile photo

Date: 2026-12-06
Status: accepted

## Context

ADR 0021 keeps the profile photo (avatar) apart from identity evidence. New borrowers finish
onboarding with a selfie but no profile photo, so the app showed initials until they found the
photo setting. The owner asked that the picture taken during onboarding be the profile photo by
default.

## Decision

- After the selfie upload succeeds, the app also uploads the same picture to
  `PUT /v1/me/avatar`, but only when the borrower has no profile photo yet.
- This is a separate copy: the avatar service re-encodes it to a 512 px square JPEG and stores
  it as the avatar. The selfie evidence itself is untouched and still never shown as an avatar.
- The borrower can change or remove the photo at any time; a later selfie retake does not
  replace a photo they chose.
- Best effort: if the avatar upload fails, onboarding carries on.

## Consequences

- Staff see the borrower's face in lists and chats from day one.
- The avatar is still personal data under ADR 0021's rules (private, encrypted, audited).
