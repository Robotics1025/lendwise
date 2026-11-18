# APP-REBUILD-001: Rebuild the borrower app screens from the Figma design

Status: in progress (started 2026-11-18)
Owner: mobile
Source of truth: Figma file `rzySjYICQ21AZn7vo41Rnh`, page "LendWise App" (index frame "00 All screens").

## Goal

A new Flutter project in `app/` holds every borrower screen, built from the Figma design.
Only the server code (`lib/data`, `lib/providers`, validation, deep links) is copied from
`mobileapp/`, because it already works against the live API. `mobileapp/` is deleted once
`app/` covers every screen.

## Rules

- Screens live in `app/lib/ui/` (design system in `lib/ui/design/`, one folder per area);
  screen logic without widgets lives in `app/lib/logic/`.
- Colours, type and spacing come from the Figma components frame (`206:209`).
- Each screen is built from `get_design_context` for its frame and checked against the
  Figma screenshot on a real phone.
- Before installing on the phone, uninstall the old app first.

## Phases

| Phase | Frames | Status |
|---|---|---|
| 1. Design system and shell | App components, App/Nav (floating), buttons | done |
| 2. Home | H1 to H9 (done), SC1, P1 | in progress |
| 3. Start and sign-in | SP1-3, OB2, OB2b, OB3, OB4, LG1-4 (done), AC3 | in progress |
| 4. Borrow | B1-B5, BS1-5, O1, O2, AP1 | to do |
| 5. Loans and repay | L0-L4, RB1-5, RB1b-3b, RS1-6, R3, O3, O4 | to do |
| 6. Verify ID and about you | K0, K0b, ID1-3, K1-K8, SF1-5, IS1-4, Q1-3, FC1-3, FCS, FCE | to do |
| 7. Account and support | A1-A6, AC1-AC7, N1-N3, LEG1-4, S2, CL1, G1-G3 | to do |

## Done when

All phases are routed, the old screens are deleted, `flutter analyze` is clean, every
screen has a widget test, and each phase is checked on the phone against Figma.
