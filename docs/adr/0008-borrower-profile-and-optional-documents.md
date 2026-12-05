# ADR 0008: Borrower profile at onboarding, and optional profile photo and income proof

- Status: Proposed
- Date: 2026-10-31

## Context

The borrower onboarding UI now has four steps: personal information, National ID verification,
employment and income, and review and consent. Onboarding so far stored only a name, a Mobile Money
number and three consents; identity documents were the two sides of the ID and an optional selfie,
always images re-encoded to JPEG (ADR 0006).

## Decision

1. `POST /v1/me/onboarding` requires a `profile`: nationality, district, address, employment status,
   occupation, optional employer, income source and monthly income. It is an immutable value object
   (`BorrowerProfile`) inside the `Onboarding` of the account. Monthly income is `Money` in UGX, whole
   shillings, 0 to 1,000,000,000, sent and returned as a decimal string (ADR 0002).
2. Two more consents are required: `accurate_information` (the borrower declares the information is
   accurate) and `identity_verification` (consent to verify the ID). Each has a notice version in
   `config/consents.json` (drafts, pending client and counsel approval).
3. The profile and consents live in the existing `identity.accounts.onboarding` JSONB. Onboardings
   recorded before this change have no profile: they load with `profile = None`, keep
   `onboarding_completed = true` and need only the two original required consents. `Me.profile` is then
   `null` and portals send the borrower through onboarding again; every new or repeated onboarding
   records a profile and all four required consents.
4. Identity documents gain two optional kinds, `profile_photo` (image rules unchanged) and
   `income_proof`, which may also be a PDF. PDFs are recognised by their leading bytes (`%PDF-`), kept
   within the same 5 MB cap, encrypted at rest and stored **as sent**: unlike images they are not
   re-encoded, so their metadata is not stripped. Documents record a `content_type` and staff read a PDF
   as `application/pdf`. Neither kind is required to submit for review.
5. The profile is self-declared and unverified. No eligibility, limit or pricing rule reads it; using it
   for credit decisions is a lending policy change that needs human approval.

## Consequences

- Migration 0010 adds `identity_documents.content_type`, makes width and height nullable for PDFs and
  guards the shape (images have dimensions; only income proofs may be PDFs).
- PDFs can carry author metadata and active content. They are only served to deciding staff with
  `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`; sanitising or rasterising PDFs is
  open work before production.
- Collecting employment and income data widens the personal data held; retention and the privacy
  notice wording need counsel review.

## Note (2026-11-08): shorter mobile onboarding

The mobile app collects gender during onboarding and asks for work and income on the loan
application, so `employment_status`, `occupation`, `income_source` and `monthly_income` are optional
on the profile. No credit rule reads them. Their absence must be decided before any rule does.
