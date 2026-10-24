# Zenka Frontend MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Zenka marketing website, redesigned borrower portal and admin console on a shared green/navy design system, backed by the backend endpoints they need (quotes, offers, lists, reason codes, roles).

**Architecture:** Three work streams with disjoint file ownership that run in parallel after two gate tasks. Stream A owns the npm workspace, design tokens and `apps/website`. Stream B owns `backend/**`. Stream C owns `apps/admin-web` and `apps/borrower-web` and codes against the API contract in this plan (mocked in tests) until Stream B lands. The backend computes every money figure; frontends only display them. Deviation from spec §11a.3: the self-declared applicant profile is stored on the application (origination) rather than in a new customers context — it is what the applicant declared at application time; a customers context arrives with real KYC.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy Core, Alembic, pytest/hypothesis; Next.js 15.5 App Router, React 19, TypeScript 5, Tailwind 4, Vitest 3, Playwright 1.64, axe-core; Node 22; npm workspaces.

**Spec:** `docs/superpowers/specs/2026-10-24-zenka-frontend-design.md` (read §5–§11a before any task).

## Global Constraints

- AGENTS.md applies in full (layering, Decimal money, idempotency, outbox, tests per feature).
- Backend commands run as `env -u PYTHONPATH uv run …` from `backend/` (ROS leaks pytest plugins).
- Path contains a space: always quote `"/home/robotics1025/Documents/project/loan /…"`.
- Colour tokens exactly as spec §5 table; mint `#22D172` never used as text on light backgrounds.
- Font: IBM Plex Sans via `next/font/google` (self-hosted at build), weights 400/500/600/700, `font-variant-numeric: tabular-nums` on all money.
- Money: UGX formatted `en-UG`, no decimals; amounts cross the API as decimal strings; no floats anywhere.
- Copy must not contain: testimonials, customer counts, ratings, awards, "approved"/"pre-approved"/"guaranteed" before a decision.
- WCAG 2.2 AA; touch targets ≥ 44 px; zoom never disabled; `prefers-reduced-motion` disables all non-essential motion.
- Website first-load transfer ≤ 300 KB; calculator client JS ≤ 15 KB.
- Placeholder legal values use the literal token `[TBC]`; production builds fail while any remain.
- Working pricing default (config, not code): 2.5%/month, reducing balance, monthly instalments rounded up to whole UGX, last instalment absorbs difference, first due date one calendar month after the quote/offer date, no fees.
- SLA default (config): 24 business hours, Mon–Fri 08:00–17:00 Africa/Kampala.
- Borrower-facing responses never include `decision.actor_id` or `decision.note`.

## Review Focus

1. **Amount input edge cases** (empty, "1,000,000" with commas, leading zeros, above max) — calculator and Apply normalise to digits and the backend rejects out-of-range with 422; pinned in Tasks B2, A4.
2. **Offer accepted after expiry or with a stale total** — acceptance must fail with 409 if `quote_total_repayable` differs from the stored offer or the offer expired; pinned in Task B4.
3. **Backend unreachable from a portal or the website** — every proxy returns 502 with a retry message, the calculator falls back to its server-rendered quote; pinned in Tasks A4, C2.
4. **Officer and borrower being the same person / role mix-ups** — self-decision still rejected; borrower never sees staff fields; pinned in Tasks B4, B6.
5. **Keyset pagination with identical `submitted_at`** — no duplicates or gaps across pages; pinned in Task B5.

## Work streams and order

```
Gate:  A1 (workspace + tokens)      B0 (API contract types)
          │                            │
Stream A: A2 → A3 → A4 → A5           │
Stream B: B1 → B2 → B3 → B4 → B5 → B6 → B7
Stream C (after A1 + B0): C1 → C2 → C3 → C4 → C5   (admin)
                          C6 → C7 → C8             (borrower, parallel with admin)
Final: X1 integration pass (all streams merged)
```

---

## Gate tasks

### Task A1: npm workspace and design tokens package

**Files:**
- Create: `package.json` (root, `"private": true`, `"workspaces": ["apps/*", "packages/*"]`, scripts `lint`, `typecheck`, `test` running each workspace)
- Create: `packages/design-tokens/package.json` (name `@zenka/design-tokens`), `tokens.json`, `scripts/build.mjs`, `dist/tokens.css`, `dist/zenka_tokens.dart`, `test/tokens.test.mjs`
- Create: `packages/ui/package.json` (name `@zenka/ui`), `src/format.ts`, `src/format.test.ts`, `src/components/{Button,Card,StatusChip,MoneyText}.tsx`, `src/index.ts`
- Delete: `apps/admin-web/package-lock.json`, `apps/borrower-web/package-lock.json`; Create: root `package-lock.json`
- Modify: `.github/workflows/ci.yml` (add job `frontend`: `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`)

**Interfaces — Produces:**
- `tokens.json`: `{ "color": { "<token>": { "light": "#hex", "dark": "#hex" } }, "radius": {...}, "space": {...} }` with every token in spec §5.
- `dist/tokens.css`: `:root { --color-<token>: #hex; ... }` and `.dark { ... }`; Tailwind 4 `@theme` block mapping `--color-*`.
- `formatUGX(amount: string): string` → `"UGX 1,089,300"`; `formatDate(iso: string): string` → `"25 Oct 2026"`; `formatRelativeDays(iso: string, now: Date): string` → `"in 5 days" | "today" | "3 days ago"`; all in `Africa/Kampala`.
- `<Button variant="primary|secondary|ghost">`, `<Card>`, `<StatusChip tone="info|success|warning|danger|neutral" icon label>`, `<MoneyText amount="..."/>` (tabular numerals).
- `parseAmountInput(raw: string): string | null` — strips spaces and commas, strips leading zeros, returns `null` for empty or any non-digit (`"1e6"`, `"12.5"`). Used by A4 and C7.

- [ ] **Step 1: Write failing token tests** in `test/tokens.test.mjs` (node:test): `contrast(tokens.brand-navy, "#FFFFFF") >= 4.5`; `contrast("#07213C", "#22D172") >= 4.5`; `contrast(brand-green-text, "#FFFFFF") >= 4.5`; `contrast(text-muted, surface) >= 4.5`; every dark-mode text/surface pair ≥ 4.5; `dist/tokens.css` contains `--color-brand-mint: #22D172`; `dist/zenka_tokens.dart` contains `Color(0xFF22D172)`.
- [ ] **Step 2: Run** `npm test -w @zenka/design-tokens` — expect FAIL (no tokens).
- [ ] **Step 3: Implement** `tokens.json` (values from spec §5; choose dark values that pass Step 1) and `scripts/build.mjs` (pure Node, no deps; WCAG relative-luminance contrast helper exported for the test).
- [ ] **Step 4: Write failing `format.test.ts`**: `formatUGX("1089300") === "UGX 1,089,300"`; `formatUGX("500000.00") === "UGX 500,000"`; `formatDate("2026-10-25T21:30:00Z") === "26 Oct 2026"` (EAT rollover); `formatRelativeDays` for −3, 0, 5 days.
- [ ] **Step 4b:** add to `format.test.ts`: `parseAmountInput("1,000,000") === "1000000"`, `(" 0050000 ") === "50000"`, `("1e6") === null`, `("") === null`, `("12.5") === null`.
- [ ] **Step 5: Implement** `format.ts` (including `parseAmountInput`) with `Intl.NumberFormat`/`Intl.DateTimeFormat`, BigInt-free string handling (strip `.00`), and the four components.
- [ ] **Step 6: Convert apps to the workspace**: add `@zenka/design-tokens` and `@zenka/ui` as `"*"` deps in both apps, `npm install` at root, confirm both apps still pass `lint`, `tsc --noEmit`, `vitest run`, `build`.
- [ ] **Step 7: Commit** `feat(design): npm workspace, Zenka design tokens and shared UI package`.

### Task B0: API contract module

**Files:**
- Create: `docs/api/mvp-contract.md` (human-readable list of the endpoints below)
- Create: `packages/api-types/package.json` (name `@zenka/api-types`), `src/index.ts`

**Interfaces — Produces (TypeScript, mirrors backend responses exactly):**
```ts
export type Money = string; // decimal string, UGX
export interface Instalment { number: number; due_date: string; principal: Money; interest: Money; amount: Money }
export interface Quote { product_id: string; product_version: number; currency: "UGX"; principal: Money;
  amount_received: Money; fees: { name: string; amount: Money }[]; total_interest: Money;
  total_repayable: Money; total_cost_of_credit: Money; monthly_interest_rate: string;
  annual_interest_rate: string; interest_basis: "reducing" | "flat"; first_due_date: string;
  instalments: Instalment[]; quoted_at: string }
export interface PublishedProduct { product_id: string; version: number; currency: "UGX"; min_amount: Money;
  max_amount: Money; min_term_months: number; max_term_months: number; monthly_interest_rate: string;
  annual_interest_rate: string; interest_basis: "reducing" | "flat"; fees: { name: string; kind: "fixed" | "percentage"; value: string }[]; published_at: string }
export type ApplicationStatus = "submitted" | "in_review" | "approved" | "offer_accepted" | "rejected" | "offer_expired";
export interface ApplicantProfile { nin: string; date_of_birth: string; mobile_money_number: string;
  income_source: "salaried" | "business" | "farming" | "casual" | "other"; monthly_income: Money;
  existing_loans: Money; purpose: string; weekly_affordable_repayment: Money }
export interface Offer { quote: Quote; issued_at: string; expires_at: string; accepted_at: string | null;
  confirmation_text_required: string }
export interface DecisionView { outcome: "approve" | "reject"; reason_codes: string[]; decided_at: string;
  actor_id?: string; note?: string } // actor_id/note: staff responses only
export interface ApplicationView { id: string; borrower_id: string; product_id: string; product_version: number;
  amount: Money; currency: "UGX"; term_months: number; status: ApplicationStatus; submitted_at: string;
  sla_due_at: string; assignee_id: string | null; applicant: ApplicantProfile | null; // null for borrower list items
  decision: DecisionView | null; offer: Offer | null }
export interface Page<T> { items: T[]; next_cursor: string | null }
export interface ReasonCode { code: string; label: string; borrower_text: string; outcome: "approve" | "reject" }
export interface ActivityItem { event_type: string; occurred_at: string; actor_id: string | null; summary: string }
export interface Me { id: string; roles: Role[] }
export type Role = "borrower" | "loan_officer" | "credit_manager" | "product_manager" | "product_approver" | "operations" | "auditor" | "admin";
export interface OriginationMetrics { open_applications: number; sla_breaches: number;
  approval_rate_30d: string | null; median_hours_to_decision_30d: string | null;
  p90_hours_to_decision_30d: string | null; submitted_per_day: { date: string; count: number }[] }
export interface ApiError { error: string; detail: string }
```

**Endpoints (all under the existing `/v1`; auth via current dev headers):**

| Method + path | Who | Body → Response |
|---|---|---|
| `GET /v1/loan-products/published` | public | → `PublishedProduct[]` (open for applications only) |
| `POST /v1/loan-quotes` | public | `{product_id, product_version, amount, term_months}` → `Quote` |
| `POST /v1/loan-applications` | borrower | existing + `applicant: ApplicantProfile` → `ApplicationView` |
| `GET /v1/me/loan-applications?cursor&limit` | borrower | → `Page<ApplicationView>` |
| `GET /v1/loan-applications?status&assignee&cursor&limit` | loan_officer, credit_manager, auditor | → `Page<ApplicationView>` |
| `POST /v1/loan-applications/{id}/assignment` | loan_officer (self), credit_manager (anyone) | `{assignee_id}` + Idempotency-Key → `ApplicationView` |
| `POST /v1/loan-applications/{id}/decision` | loan_officer, credit_manager | `{outcome, reason_codes: string[1..4], note}` + Idempotency-Key → `ApplicationView` (approve issues offer) |
| `POST /v1/loan-applications/{id}/offer/acceptance` | borrower (owner) | `{quote_total_repayable, confirmation_text}` + Idempotency-Key → `ApplicationView` |
| `GET /v1/loan-applications/{id}/activity` | staff | → `ActivityItem[]` |
| `GET /v1/reason-codes` | staff | → `ReasonCode[]` |
| `GET /v1/origination/metrics` | staff | → `OriginationMetrics` |
| `GET /v1/me` | any authenticated | → `Me` |
| `GET/POST/PATCH /v1/loan-products…` | product_manager, product_approver | per Task B3 |

- [ ] **Step 1:** Write both files exactly as above. `npm run typecheck -w @zenka/api-types` passes.
- [ ] **Step 2: Commit** `docs(api): MVP API contract and shared TypeScript types`.

---

## Stream B — backend (`backend/**` only)

### Task B1: Product terms carry a monthly rate and interest basis

**Files:** Modify `backend/src/lending/loan_products/domain/terms.py`, `application/{commands,contracts,views,service}.py`, their tests; Modify `backend/src/lending/shared/application/security.py` (add roles from B0 `Role`).

**Interfaces — Produces:** `VersionTerms.monthly_interest_rate: Decimal` (percent, 4 dp, ≤ 100), `VersionTerms.interest_basis: InterestBasis` (`StrEnum`: `REDUCING="reducing"`, `FLAT="flat"`), property `annual_interest_rate = monthly_interest_rate * 12`. `PublishedTerms` gains `monthly_interest_rate`, `interest_basis`; keeps `annual_interest_rate`.

- [ ] **Step 1: Failing tests** in `tests/unit/loan_products/test_terms.py`: `test_annual_rate_is_twelve_times_monthly` (`"2.5000"` → `"30.0000"`); `test_interest_basis_required` (missing → `InvalidProduct`); hypothesis: any monthly rate in [0, 8.3333] with ≤ 4 dp round-trips through `PublishedTerms`.
- [ ] **Step 2: Run** `env -u PYTHONPATH uv run pytest tests/unit/loan_products -q` — expect FAIL.
- [ ] **Step 3: Implement**; replace `annual_interest_rate` inputs in `TermsInput` with `monthly_interest_rate` + `interest_basis`; update existing tests' fixtures mechanically.
- [ ] **Step 4: Run** full `pytest -q`, `mypy`, `ruff check .` — all pass.
- [ ] **Step 5: Commit** `feat(loan-products): monthly rate and interest basis on product terms`.

### Task B2: Quote calculation and `POST /v1/loan-quotes`

**Files:** Create `backend/src/lending/origination/domain/quote.py`, `backend/src/lending/origination/presentation/quotes_http.py`; Modify `origination/domain/loan_application.py` (`ProductTerms` gains `monthly_interest_rate: Decimal`, `interest_basis: str`, `fees: tuple[QuoteFee, ...]`), `lending/main.py` (adapter `PublishedTermsCatalog` mapping `LoanProductService.get_terms` → `ProductTerms`; seed dev product `personal-loan` v1 via the product service on dev startup: UGX 100,000–5,000,000, 1–12 months, monthly 2.5000, reducing, no fees). Test: `tests/unit/origination/test_quote.py`, `tests/integration/origination/test_quotes_http.py`.

**Interfaces — Produces:** `compute_quote(terms: ProductTerms, amount: Money, term_months: int, as_of: date) -> Quote` (frozen dataclass mirroring B0 `Quote`). Algorithm:
```
r = monthly_rate / 100
reducing: payment = ceil_to_shilling(P*r / (1 - (1+r)^-n)); interest_k = round_half_up(balance*r)
flat:     payment = ceil_to_shilling((P + P*r*n) / n);      interest_k = round_half_up(P*r)
k < n: amount = payment, principal = payment - interest_k;  k = n: principal = remaining balance, amount = principal + interest_k
due_date_k = as_of + k calendar months (clamp to month end)
fees: fixed = value; percentage = round_half_up(P*value/100); amount_received = P - sum(fees)
total_cost_of_credit = total_interest + sum(fees)
```

- [ ] **Step 1: Failing unit tests** (pinned values):
  - `test_reducing_1m_6m_2_5pct`: instalments 1–6 amounts all `181550`; interests `[25000, 21086, 17075, 12963, 8748, 4428]`; `total_repayable == 1089300`; `total_interest == 89300`; `amount_received == 1000000`.
  - `test_reducing_5m_12m_2_8pct`: instalments 1–11 `496333`, instalment 12 `496320`, total `5955983`.
  - `test_single_month`: 100,000 × 1 → one instalment `102500`.
  - `test_flat_1m_6m`: instalments 1–5 `191667`, last `191665`, total `1150000`.
  - `test_due_dates_clamp_month_end`: as_of 2026-01-31, 2 months → `2026-02-28`, `2026-03-31`.
  - `test_fees_reduce_amount_received`: fixed fee 5,000 → `amount_received == P - 5000`, `total_cost_of_credit == interest + 5000`.
  - hypothesis: sum of principals == P; every amount ≥ 0; last ≤ payment.
  - `test_amount_outside_bounds_rejected` reuses `_ensure_within_terms` (raises `InvalidApplication`).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** `compute_quote` with `Decimal` only.
- [ ] **Step 4: Failing HTTP tests**: 200 with pinned body for 1,000,000/6; `"amount": 1000000` (number) → 422; `"1,000,000"` → 422; unknown version → 404; above max → 422 `domain_rule_violation`; no auth headers required; `GET /v1/loan-products/published` lists `personal-loan` v1 with `monthly_interest_rate "2.5000"`.
- [ ] **Step 5: Implement** router + product published router (read side of B3 may land here); **Step 6:** full gates pass. **Step 7: Commit** `feat(origination): loan quotes computed server-side`.

### Task B3: Loan products HTTP API

**Files:** Create `backend/src/lending/loan_products/presentation/http.py`; Modify `lending/main.py`; Test `tests/integration/loan_products/test_http_api.py`.

**Interfaces — Produces:** `GET /v1/loan-products` (staff: list `ProductView`), `GET /v1/loan-products/{id}`, `POST /v1/loan-products/{id}/drafts` (body `TermsInput` JSON), `PATCH /v1/loan-products/{id}/drafts/{version}`, `POST /v1/loan-products/{id}/versions/{version}/publication` (`{approval_reference}`), `POST …/retirement` (`{reason}`); all writes need `Idempotency-Key`. `product_manager` drafts/revises; publish and retire require `product_approver` **and** maker-checker (approver ≠ author).

- [ ] **Step 1: Failing tests:** draft→publish happy path; author publishing own draft → 422 `domain_rule_violation`; product_manager without approver role publishing → 403; borrower GET list → 403; replay same key → identical body.
- [ ] **Step 2–4:** run (FAIL), implement, run gates. **Step 5: Commit** `feat(loan-products): HTTP API with maker-checker publication`.

### Task B4: Application lifecycle — applicant profile, SLA, assignment, reason codes, offer and acceptance

**Files:** Modify `origination/domain/loan_application.py`, `origination/domain/events.py`, `origination/application/{commands,service,views,ports}.py`, `origination/infrastructure/{in_memory,postgres}.py`, `origination/presentation/http.py`; Create `origination/domain/applicant.py`, `origination/domain/sla.py`, `backend/config/reason-codes.json`, `backend/config/origination.json` (`{"sla_business_hours": 24, "offer_validity_days": 7, "business_day_start": "08:00", "business_day_end": "17:00", "timezone": "Africa/Kampala"}`), `backend/migrations/versions/20261025_0002_application_lifecycle.py`; Tests across `tests/unit/origination/`, `tests/integration/origination/`.

**Interfaces — Produces:**
- `ApplicantProfile` value object (validation: NIN 14 chars `^[A-Z]{2}[0-9A-Z]{12}$`; DOB → age 18–75 at submission; Uganda MSISDN `^2567[0-9]{8}$`; monetary fields `Money` UGX ≥ 0; purpose 3–200 chars).
- `business_deadline(start: datetime, hours: int, calendar: BusinessCalendar) -> datetime`.
- `LoanApplication`: `assign(assignee_id, at)` (submitted → in_review; reassign allowed while in_review), `approve(actor_id, reason_codes, note, decided_at, offer_quote, offer_expires_at)` (issues `Offer`), `reject(actor_id, reason_codes, note, decided_at)`, `accept_offer(borrower_id, total_repayable, confirmation_text, at)` (approved → offer_accepted; raises `StateConflict` if expired or total mismatch), `expire_offer(at)`. Approve/reject allowed from `submitted` or `in_review`.
- Events: new `ApplicationAssigned`, `OfferAccepted`, `OfferExpired`; `LoanApproved` gains `reason_codes`, `offer_total_repayable`, `offer_expires_at`; `ApplicationRejected` gains `reason_codes`.
- Reason codes: `ReasonCodeCatalog.load(path) -> ReasonCodeCatalog`; decision rejects unknown codes, codes whose `outcome` differs, more than 4, or zero. Draft catalogue (marked `"status": "draft — needs client approval"`): reject `R01 affordability`, `R02 incomplete_information`, `R03 identity_unverified`, `R04 existing_debt`, `R05 outside_product_rules`; approve `A01 meets_criteria`.
- Borrower confirmation text must equal exactly `f"I understand I will repay UGX {total:,} by {last_due_date:%d %b %Y}"` (e.g. "I understand I will repay UGX 1,089,300 by 25 Apr 2027"), built by the backend and returned as `Offer.confirmation_text_required`.

- [ ] **Step 1: Failing unit tests:** profile validation table (each bad field → `InvalidApplication` naming the field); `business_deadline` Fri 16:00 + 24 h → following Wed 13:00 (Fri 1 h, Mon 9 h, Tue 9 h, Wed 5 h); a Saturday submission starts counting Mon 08:00; assign moves status; approve from in_review issues offer with expiry +7 days; `accept_offer` with wrong total → `StateConflict`; after expiry → `StateConflict`; accept twice → `StateConflict`; reason-code rules (unknown, wrong outcome, 0, 5 codes).
- [ ] **Step 2: Failing integration tests** (in-memory **and** postgres via existing fixtures): submit stores profile and `sla_due_at`; approve stores offer snapshot (quote computed at decision time via `compute_quote`); acceptance idempotent replay; borrower `GET` omits `decision.actor_id` and `decision.note`; staff `GET` includes them; self-decision still rejected; acceptance by another borrower → 404.
- [ ] **Step 3: Implement** domain → application → adapters → migration `0002` (columns: applicant jsonb, sla_due_at, assignee_id, reason_codes text[], note, offer jsonb, offer_expires_at, offer_accepted_at, acceptance jsonb; status CHECK extended). Postgres drift test must stay green.
- [ ] **Step 4: Run** all gates. **Step 5: Commit** `feat(origination): applicant profile, SLA, assignment, reason codes, binding offers`.

### Task B5: Application lists with keyset pagination

**Files:** Modify origination `application/ports.py` (`ApplicationQueries` port: `list(filter: ApplicationFilter, cursor: str | None, limit: int) -> tuple[list[LoanApplication], str | None]`), adapters, `presentation/http.py`; Test `tests/integration/origination/test_listing.py`.

- [ ] **Step 1: Failing tests:** borrower `/v1/me/loan-applications` returns only own, newest first; officer list filters `status=submitted`, `assignee=me`; 25 applications with **identical `submitted_at`** paged by `limit=10` → 3 pages, 25 unique ids, no gaps (cursor = base64 of `submitted_at|id`); tampered cursor → 422; `limit` > 100 → 422; borrower calling officer list → 403. Run for in-memory and postgres.
- [ ] **Step 2–4:** run, implement (order by `submitted_at DESC, id DESC`), gates. **Step 5: Commit** `feat(origination): paginated application lists`.

### Task B6: Activity, reason codes, metrics, `me`

**Files:** Create `origination/presentation/staff_http.py`, `origination/application/queries.py`, `shared/presentation/me_http.py`; adapters read outbox rows by `aggregate_id`. Tests `tests/integration/origination/test_staff_http.py`.

- [ ] **Step 1: Failing tests:** activity for an approved app lists `ApplicationSubmitted`, `ApplicationAssigned`, `LoanApproved` in order with summaries (e.g. "Approved by officer-1 (A01)"); borrower → 403; reason codes endpoint returns catalogue; metrics with 3 decided apps (decision durations 2 h, 4 h, 30 h) → median `"4.0"`, p90 `"24.8"` (linear interpolation between closest ranks), approval rate over last 30 days; `GET /v1/me` echoes id and roles; no auth → 401.
- [ ] **Step 2–4:** run, implement, gates. **Step 5: Commit** `feat(origination): activity timeline, reason codes, metrics, me endpoint`.

### Task B7: Expire offers job and dev seed

**Files:** Create `origination/application/expire_offers.py` (`expire_due_offers(now) -> int`), CLI `backend/src/lending/cli.py` (`python -m lending.cli expire-offers`); Modify dev seed in `main.py` to also create one application in each status for demo when `LENDING_SEED_DEMO=1` (dev only). Tests: expired offers transition and emit `OfferExpired`; non-expired untouched; idempotent second run returns 0.
- [ ] Steps: failing test → run → implement → gates → **Commit** `feat(origination): offer expiry job and demo seed`.

---

## Stream A — website (`apps/website`, after A1)

### Task A2: Website app shell, legal content and placeholder guard

**Files:** Create `apps/website/` (Next 15.5, same scaffold flags as other apps, port 3002), `src/content/legal.ts` (`LEGAL = { entityName: "[TBC]", umraLicence: "[TBC]", companyNumber: "[TBC]", pdpoRegistration: "[TBC]", address: "[TBC]", phone: "[TBC]", whatsapp: "[TBC]", email: "[TBC]", ratesAsOf: "[TBC]" }`), `src/app/layout.tsx` (IBM Plex Sans, tokens.css), `src/components/{RegulatoryStrip,SiteHeader,SiteFooter,MobileCtaBar}.tsx`, `scripts/check-placeholders.mjs`, `e2e/shell.spec.ts`.

- [ ] **Step 1: Failing tests:** `check-placeholders` exits 1 when any `[TBC]` exists and `NODE_ENV=production` & `ZENKA_ALLOW_PLACEHOLDERS` unset, 0 otherwise (vitest spawning the script on a temp fixture); Playwright at 360 px and 1280 px: regulatory strip visible, header nav links, footer shows every `LEGAL` field, no horizontal scroll, axe no serious/critical violations.
- [ ] **Step 2–4:** run, implement (`"prebuild": "node scripts/check-placeholders.mjs"`), run. **Step 5: Commit** `feat(website): shell, legal content and placeholder guard`.

### Task A3: Hero with animated phone journey

**Files:** `src/components/hero/{Hero,PhoneJourney}.tsx`, `src/components/hero/phone-journey.css`, `e2e/hero.spec.ts`.

Hero copy (exact): headline "Borrow UGX 100,000 – 5,000,000." / "Straight to your mobile money."; subhead "From 2.5% a month (30% a year) on a reducing balance. 1 to 12 months. Every shilling shown before you accept."; primary CTA "Check your loan cost" (links `#calculator`); secondary "How it works". Checklist card: "Loans from UGX 100,000 to 5,000,000", "Choose 1 to 12 months", "No hidden fees", "Money sent to MTN MoMo or Airtel Money". Range and rate text come from the published product (server fetch, fallback to config) — never hard-coded in JSX.

`PhoneJourney`: pure CSS keyframes, 4 frames (amount entry → total shown → SMS "UGX 750,000 sent to MTN 0772…" → receipt "Payment received. Thank you."), 12 s loop, `animation-play-state: paused` when off-screen (IntersectionObserver) and static frame 2 under `prefers-reduced-motion`.

- [ ] **Step 1: Failing Playwright tests:** headline text exact; CTA scrolls to `#calculator`; with `reducedMotion: "reduce"` the phone has `animation-name: none`; hero section transfers no image > 0 bytes (SVG/CSS only).
- [ ] **Step 2–4:** run, implement, run. **Step 5: Commit** `feat(website): hero and animated phone journey`.

### Task A4: Loan cost calculator

**Files:** `src/app/api/quote/route.ts` (proxy → `POST {BACKEND_URL}/v1/loan-quotes`, 10 s timeout, 502 `backend_unavailable`), `src/components/calculator/{Calculator,CostBreakdown,ScheduleTable}.tsx`, `src/components/calculator/Calculator.test.tsx` (uses `parseAmountInput` from `@zenka/ui`), `e2e/calculator.spec.ts`.

Server component renders a default quote (UGX 1,000,000 × 6) so the section works with JS disabled (a `<form method="get">` fallback re-renders with query params). Client island updates via `/api/quote`, debounced 300 ms, numbers tween ≤ 200 ms. Output order exactly per spec §6 item 4; "Total you repay" largest.

- [ ] **Step 1: Failing unit tests:** typing `"1,000,000"` sends `amount: "1000000"`; Calculator with mocked fetch renders `UGX 1,089,300` as total; out-of-range amount shows the backend `detail` next to the field; 502 keeps last good quote and shows "Couldn't update — showing your last result. Try again." with a retry button.
- [ ] **Step 2: Failing Playwright:** JS disabled → default quote visible and form submit recomputes; client bundle for `/` ≤ 300 KB transferred and calculator chunk ≤ 15 KB.
- [ ] **Step 3–4:** implement, run. **Step 5: Commit** `feat(website): server-computed loan cost calculator`.

### Task A5: Remaining sections

**Files:** `src/components/sections/{LoanTypes,HowItWorks,Eligibility,FeesTable,NeverDo,Security,TroubleRepaying,Complaints,Faq}.tsx`, `src/content/{faq,fees,never-do}.ts`, `src/components/RevealOnScroll.tsx`, `e2e/sections.spec.ts`.

Order per spec §6 items 5, 7–14 (item 6 "Business line of credit" cut per §11a.5; LoanTypes shows only products returned by `/v1/loan-products/published` plus "Mobile money disbursement" and "Transparent terms" tiles). NeverDo items exact: "We never read your contacts, messages or call logs." / "We never contact your family or friends about your loan." / "We tell you the name of anyone who will contact you about repayment." / "We never ask for your Mobile Money PIN." FAQ uses `<details>`. RevealOnScroll: one-time fade/translate-y 12 px, 240 ms ease-out, 40 ms stagger, none under reduced motion.

- [ ] **Step 1: Failing Playwright:** every section heading present in order; page contains none of `/testimonial|customers|award|rated|pre-approved|guaranteed/i`; FAQ toggles by keyboard; axe clean; reduced motion → sections visible without animation.
- [ ] **Step 2–4.** **Step 5: Commit** `feat(website): content sections`.

---

## Stream C — portals (after A1 and B0)

Shared rules for all C tasks: keep existing proxy/idempotency/session code; proxies forward the new endpoints from B0 verbatim; all tests mock the proxy or backend (no live backend needed); each task ends with app `lint`, `typecheck`, `vitest run`, `build`, Playwright (360 px + 1280 px), axe clean.

### Task C1: Admin console shell and dev roles

**Files:** `apps/admin-web/src/components/shell/{Sidebar,TopBar,ThemeToggle,ComingSoon}.tsx`, `src/app/(console)/layout.tsx`, modify dev sign-in to choose roles (multi-select of B0 `Role` staff values), `src/lib/session.ts` (cookie stores `{id, roles}`), `src/lib/nav.ts` (items: Home, Applications, Loans, Collections, Payments, Portfolio, Products, Customers, Audit log, Admin; each with `phase: "mvp" | 2 | 3` and `roles`).

- [ ] **Step 1: Failing tests:** nav hides items the role cannot use (auditor sees Applications, Audit log; not Products edit); phase ≠ mvp routes render `ComingSoon` with "Coming in phase N"; theme toggle persists to `localStorage` key `zenka-theme` and sets `.dark`; sidebar collapses to a sheet below 1024 px.
- [ ] **Step 2–4.** **Step 5: Commit** `feat(admin-web): console shell, role-aware navigation, theme toggle`.

### Task C2: Application queue

**Files:** `src/app/(console)/applications/page.tsx`, `src/components/queue/{QueueTable,SavedViews,Filters,SlaChip,AssignDialog}.tsx`, proxy routes `src/app/api/applications/route.ts` (GET list), `src/app/api/applications/[id]/assignment/route.ts`.

Saved views: My queue (`assignee=me`), Unassigned (`status=submitted`), Due today (client filter `sla_due_at` today EAT), Decided (`status=approved,rejected,offer_accepted`). SlaChip: `> 4h` neutral, `≤ 4h` warning "Due in 3h", past danger "Overdue 2h" — always icon + text. Bulk select → Assign only.

- [ ] **Step 1: Failing tests:** table renders 3 mocked rows with amount `UGX 1,000,000`, SLA chip states for the three thresholds, "Load more" uses `next_cursor`, bulk assign calls assignment once per selected id with distinct Idempotency-Keys, 502 shows retry banner, no "Approve" control exists on the queue page.
- [ ] **Step 2–4.** **Step 5: Commit** `feat(admin-web): application queue with saved views and SLA chips`.

### Task C3: Decision screen redesign

**Files:** modify `src/app/(console)/applications/[id]/page.tsx`, `src/components/ApplicationReview.tsx`; create `src/components/review/{ReviewHeader,OverviewTab,ApplicantTab,ActivityTab,DecisionPanel,ReasonCodePicker}.tsx`, proxies for `reason-codes` and `activity`.

ApplicantTab shows profile fields under a banner "Self-declared — not verified" (info tone). DecisionPanel: outcome toggle, ReasonCodePicker filtered by outcome (1–4), note (internal, labelled "Internal note — never shown to the borrower"), existing confirmation dialog and key-reuse logic kept. Approved state shows the issued offer summary (total repayable, expiry).

- [ ] **Step 1: Failing tests:** cannot submit with 0 or 5 codes; reject codes hidden when outcome=approve; payload `{outcome, reason_codes, note}`; activity tab lists mocked items newest last; banner text exact; existing 409/422/retry tests still pass.
- [ ] **Step 2–4.** **Step 5: Commit** `feat(admin-web): decision screen with reason codes, applicant and activity tabs`.

### Task C4: Products screens

**Files:** `src/app/(console)/products/{page,[id]/page}.tsx`, `src/components/products/{VersionsTable,TermsForm,PublishDialog}.tsx`, proxies for B3 endpoints.

- [ ] **Step 1: Failing tests:** versions table shows status chips (draft/published/retired) and "Open for applications" marker; TermsForm validates monthly rate ≤ 2.8 with a non-blocking warning "Above the 2.8% monthly money-lender cap — check with compliance" (warning, since the cap is policy); publish dialog shows author vs approver and is disabled when they match; product_manager without approver role sees no Publish button.
- [ ] **Step 2–4.** **Step 5: Commit** `feat(admin-web): loan products screens with maker-checker publishing`.

### Task C5: Admin home v0

**Files:** `src/app/(console)/page.tsx`, `src/components/home/{KpiTile,SubmittedChart}.tsx`; chart via inline SVG (no chart library) with a visible data table toggle.

- [ ] **Step 1: Failing tests:** four KPI tiles render values from mocked `OriginationMetrics` (`null` → "Not enough data yet"); chart has `role="img"` with an `aria-label` summarising the trend and a table with the same numbers; officers land on Applications if they lack metrics access (auditor/credit_manager see home).
- [ ] **Step 2–4.** **Step 5: Commit** `feat(admin-web): home overview from origination metrics`.

### Task C6: Borrower shell, home and status

**Files:** `apps/borrower-web/src/components/shell/{BottomTabs,SideRail,AppHeader}.tsx`, `src/app/(portal)/layout.tsx`, `src/app/(portal)/page.tsx` (Home), `src/components/home/{ApplicationCard,StatusStepper,EmptyLoanState}.tsx`; replace localStorage list with `GET /v1/me/loan-applications`; remove `src/lib/recent-applications.ts`.

Tabs: Home · Loans · Pay · Help (icons + labels). Loans and Pay render EmptyLoanState "Your loan details will appear here once your loan is active." Stepper steps: Submitted → In review → Decision → Offer accepted → Money sent (last step always "Coming soon" until disbursement exists).

- [ ] **Step 1: Failing tests:** bottom tabs at 360 px, side rail at 1280 px; Home with an `approved` application shows "Your offer is ready" card linking to the offer; `rejected` shows borrower_text of reason codes, never an officer id; stepper marks current step with `aria-current="step"`; `localStorage` no longer read.
- [ ] **Step 2–4.** **Step 5: Commit** `feat(borrower-web): portal shell, home and application status`.

### Task C7: Apply with profile and live cost preview

**Files:** modify `src/components/ApplyForm.tsx` into a 3-step flow `src/components/apply/{StepLoan,StepAboutYou,StepReview}.tsx`; quote proxy `src/app/api/quote/route.ts`; products from `/v1/loan-products/published` (remove `src/lib/product.ts` fixture).

Step 1 amount/term with live Quote (amount parsed with `parseAmountInput` from `@zenka/ui`). Step 2 the 8 profile fields with helper text explaining why each is asked. Step 3 review: "This is an estimate. Your final offer is shown after review." Progress indicator "Step 2 of 3".

- [ ] **Step 1: Failing tests:** profile validation messages per field (NIN, phone `2567XXXXXXXX`, age); preview total updates from mocked quote; submit body includes `applicant`; existing idempotency/double-submit tests still pass; back navigation keeps entered values.
- [ ] **Step 2–4.** **Step 5: Commit** `feat(borrower-web): three-step apply with profile and cost preview`.

### Task C8: Offer acceptance (Key Facts)

**Files:** `src/app/(portal)/applications/[id]/offer/page.tsx`, `src/components/offer/{KeyFacts,AcceptOffer}.tsx`, proxy `src/app/api/loan-applications/[id]/offer/acceptance/route.ts`.

KeyFacts order exactly per spec §11a.2 / research Step 5: Total to repay (largest), amount you receive and to which number, instalments table, rates per month and year with basis, each fee, late-payment rule, early repayment allowed, how to complain. AcceptOffer: the borrower must type or tap to confirm `offer.confirmation_text_required`; button disabled until it matches; sends `quote_total_repayable`.

- [ ] **Step 1: Failing tests:** sections in the exact order; accept disabled until confirmation matches; expired offer shows "This offer expired on …" and no accept button; 409 re-fetches and shows current state; Playwright 360 px no horizontal scroll.
- [ ] **Step 2–4.** **Step 5: Commit** `feat(borrower-web): key facts and offer acceptance`.

---

## Task X1: Integration pass

**Files:** `infrastructure/docker-compose.dev.yml` (add nothing), `README.md` (run all three apps), `e2e/full-journey.spec.ts` at repo root using Playwright against real dev backend (Postgres) + website + both portals.

- [ ] **Step 1:** Start dev DB, `alembic upgrade head`, backend with `LENDING_SEED_DEMO=1`, all three apps.
- [ ] **Step 2: Journey test:** website calculator shows `UGX 1,089,300` for 1,000,000 × 6 → borrower signs in, applies with profile → officer assigns, approves with `A01` → borrower sees offer, accepts with exact confirmation → admin activity shows Submitted, Assigned, Approved, OfferAccepted.
- [ ] **Step 3:** All backend gates, all workspace gates, Codex read-only review of the branch (`codex exec -m gpt-6-sol -s read-only`), fix findings.
- [ ] **Step 4: Commit** `test: end-to-end borrower and officer journey`.
