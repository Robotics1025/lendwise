# ADR 0029: GnuGrid CRB as a national ID registry provider

- Status: Proposed
- Date: 2026-11-26
- Builds on: ADR 0011 (automatic identity review)

## Context

ADR 0011 made the national ID registry a port (`NationalIdRegistry`) with ioTec Verify as the
first provider. LendWise has signed with GnuGrid CRB, a licensed credit reference bureau that
also relays NIRA's answers through its ID Validation API (v1.04). Using one provider for both
identity and, later, credit reports keeps one contract, one set of keys and one bill.

## Decision

Add `GnuGridRegistry` (`identity/infrastructure/gnugrid.py`) as a second adapter for the same
port. It is chosen with `KYC_AUTO_REVIEW=gnugrid` and needs `GNUGRID_BASE_URL`,
`GNUGRID_CLIENT_ID` and `GNUGRID_CLIENT_SECRET` (the base URL must be `https://`).

- Authentication: client-credentials token from `POST {base}/v1/oauth/token`, kept until 60 s
  before its `expires_in`, renewed once if a call answers 401.
- Check: `POST {base}/v1/validate-personal-info` with NIN, card number, surname, given names,
  date of birth and `client_consented: "Yes"`. Consent is real: onboarding requires the
  borrower's `identity_verification` and `credit_reference_check` consents before any ID is
  submitted.
- Mapping: `nin_status` NOT FOUND makes the details not belong together; `matching_status`
  YES/NO is the names-and-date-of-birth answer (used for both details and name, as with
  ioTec); `card_status` VALID / INVALID / NOT ACTIVE is the card answer. Unknown words are
  unknown. `status: FAILED`, HTTP errors and odd bodies are "no answer": staff decide.
- The review rule (`automatic_decision`) and `KYC_AUTO_DECISIONS` are unchanged: by default only
  clear matches are verified automatically; problems go to staff.

## Consequences

- Every successful check is billed by GnuGrid. Keys live in Secret Manager in production, never
  in the repository.
- The test URL is `https://demo.gnugridcrb.com/api`; GnuGrid gives the live URL at go-live.
- Credit score and full credit reports (Credit Score API v1.04, Enquiries API v1.08) are a
  separate step in the credit context.
