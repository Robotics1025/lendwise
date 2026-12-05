# ADR 0011: Automatic identity review through a national ID registry port

- Status: Proposed
- Date: 2026-11-11

## Context

Staff review every submitted ID today (ADR 0006), which does not scale. Providers such as ioTec
Verify check a NIN, card number, date of birth and names against NIRA. ioTec Verify has no
sandbox: every check spends prepaid credit (UGX 500 per ID check on the Starter plan, seen
2026-11-11). We need to build and test automatic review before buying credit, and swap
providers without touching the decision rules.

## Decision

Three pieces, each with one job and depending only on abstractions:

1. `NationalIdRegistry` (application port): asks the registry and returns a `RegistryAnswer`
   (details match, name match, card valid; each may be unknown), or raises
   `RegistryUnavailable`.
2. `automatic_decision` (pure domain rule in `registry_review.py`): everything confirmed is
   `verify ID_OK`; a clear problem is `reject` with `ID_EXPIRED_OR_INVALID`,
   `ID_DETAILS_MISMATCH` or `NAME_MISMATCH`, but only in `verify_and_reject` mode; anything
   unknown is left for staff.
3. `RegistryVerifier` (application): an `IdentityVerifier` that joins the two. Outages and
   unclear answers leave the identity pending for staff.

Adapters: `FakeNationalIdRegistry` (development and tests; the NIN's last three digits choose
the answer) and `IotecVerifyRegistry` (real, spends credit).

Configuration: `KYC_AUTO_REVIEW` = `off` (default) | `fake` (development only) | `iotec`;
`KYC_AUTO_DECISIONS` = `verify_only` (default) | `verify_and_reject`. Automatic rejection of a
real borrower needs a human's approval before `verify_and_reject` is set in production.

Test scenarios (fake registry, NIN digits before the final letter):

| NIN ends | Answer | `verify_only` | `verify_and_reject` |
|---|---|---|---|
| `…000X` | details mismatch | staff | rejected `ID_DETAILS_MISMATCH` |
| `…111X` | name mismatch | staff | rejected `NAME_MISMATCH` |
| `…222X` | card not valid | staff | rejected `ID_EXPIRED_OR_INVALID` |
| `…333X` | registry down | staff | staff |
| `…444X` | registry unsure | staff | staff |
| anything else | match | verified | verified |

Fake mobile money uses the same idea (ADR 0010): numbers ending `991` fail, `781` stay pending.

## Consequences

- Automatic review can be built and tested without credit; turning on ioTec is configuration.
- ioTec's exact `matchingStatus` and `cardStatus` values are taken from its spec examples
  (`"true"`, `"Valid"`); unrecognised values count as unknown and go to staff. Confirm them with
  the first paid checks.
- Selfie-to-ID face match and liveness are not part of this decision yet.
