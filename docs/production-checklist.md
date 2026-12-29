# LendWise Production Readiness Checklist

Status tracker for moving LendWise from `feature/app-feedback` to production. All engineering work respects [AGENTS.md](../AGENTS.md) (modular monolith DDD/hexagonal boundaries, `Decimal` money, UTC timestamps, idempotency keys, atomic outbox, and mandatory human approval checkpoints).

**Legend:** `[ ]` pending · `[~]` in progress · `[x]` completed & verified · **Human checkpoint** = requires explicit owner/legal/compliance approval (agents must not decide or enable).

---

## A. Backend Security & Reliability (`backend/`)

- [x] **Redact OTP/subjects from SMTP failure logs** (`identity/application/service.py`) — verified with `caplog` failing-`EmailSender` regression tests.
- [x] **Add password login brute-force lockout** (`identity`, migration `0029`) — 5 attempts / 15-min lockout (`429 login_locked`), dummy hash timing parity, reset on password reset/set.
- [x] **Persist AI assistant conversations in PostgreSQL** (`support`, migration `0030`) — `support.assistant_conversations` + `PostgresConversationStore`, wired in `lending.main` and `conftest.py`.
- [x] **Align AI assistant & notification deep-link routes with active Flutter `app/`** (`support`, `notifications`).
- [x] **Implement borrower offer-decline endpoint** (`POST /v1/loan-applications/{id}/offer/decline`, `origination`, migration `0031`) — `ApplicationStatus.OFFER_DECLINED`, `OfferDeclined` event, idempotent command, Postgres check constraints, HTTP/unit/integration/permission tests.
- [x] **Backend verification gate**: `alembic heads` = single `0031 (head)`, `ruff check`, `ruff format --check`, `mypy` (199 files), and full `pytest` **2,624/2,624 passing** (2,622 passed on full run + 2 stale `0028` assertions in `test_production_app.py` updated to `0031` and re-run `27/27 passed`, including live PostgreSQL 16 testcontainers).
- [x] **Patch fixable Trivy vulnerability findings** (Trivy `0.77.0`, DB `2026-12-29`):
  - `package-lock.json`: **`0` vulnerabilities** (down from `4`: `vite` → `8.4.6` fixing **CRITICAL** `CVE-2026-140097`; `terser` patched; `fflate` override `0.7.5` + stale lockfile entry pruned; `semver` overrides `7.8.6` / `6.3.2` + stale `sharp` nested entry pruned).
  - `app/pubspec.lock`: **`0` vulnerabilities**. Dockerfiles: **`0` misconfigurations**.
  - `backend/uv.lock`: `opentelemetry-api` `1.45.1` → `1.46.2` (fixed `CVE-2026-126360`).
  - Remaining upstream-unfixed (`backend/uv.lock`, no fixed release in Trivy DB yet): `orjson` `3.13.0` (`1 CRITICAL` `CVE-2026-120506`, `2 HIGH` `CVE-2026-111182`/`CVE-2026-111186`, `1 MEDIUM` `CVE-2026-111189`) and `pillow` `13.0.0` (`1 MEDIUM` `CVE-2026-137940`).
  - Secrets: **0 tracked** (only 2 MEDIUM hits in gitignored local `backend/.env` — verified ignored by `.gitignore:14`).
- [ ] **AI assistant upgrades** (targeted improvements, not full rewrite): hybrid/embedding search over `backend/config/knowledge/`, read-only loan/limit/schedule lookup tools, Postgres/Redis-backed rate limiting, hallucination eval suite.
- [ ] **Field-level encryption for NIN & card numbers at rest** (`identity`, `origination` applicant snapshot) — *Wave 2*
- [ ] **Staff MFA (TOTP / step-up)** (`identity`, `apps/admin-web`) — *Wave 2*
- [ ] **Automatic overdue-to-default transition feeding `credit` limit freezes** (`servicing` → `credit`) — *Wave 2 (blocked on owner confirming `default_after_days` & default policy)*
- [ ] **Durable retryable transactional email queue** (`identity`) — *Wave 2*
- [ ] **Early-repayment interest rebate & default penalty cap verification** (`servicing`, `origination`) — *Wave 2 (blocked on policy/legal sign-off)*
- [ ] **Personalised loan agreement generation & archival per loan** (`origination` / `servicing`) — *Wave 2 (blocked on counsel-approved template)*
- [ ] **Mobile-money account name match before payout & card refund/chargeback handling** (`servicing`) — *Wave 2*

---

## B. Admin Console (`apps/admin-web/`)

- [x] **Add `offer_declined` status pill** (`src/lib/status.ts`, `packages/api-types/src/index.ts`).
- [x] **Full P0/P1/P2 responsiveness fixes across 30 files** — wrapped `Team` table, fixed mobile-clipped `DatePicker` / `Notifications` / `RowMenu` (portal + viewport clamping) and modal buttons, pushed dual-sidebar/cramped `lg:` breakpoints to `xl:`, added mobile `Sidebar` close/Escape, fixed Overview charts/table, Support split-pane, Levels/Loans/Payments/Customers/SendMessage grids & drawers.
- [x] **Verified**: `eslint` (0 errors, 0 warnings), `tsc --noEmit` (0 errors), `vitest` (`50/50` passed).
- [ ] **Browser visual QA pass** in Chrome (needs Chrome remote debugging enabled or live preview URL).

---

## C. Website (`apps/website/`)

- [x] **Add public Google Play–required legal & deletion pages** — `/privacy` (updated to Google Cloud Run / Cloud SQL processors), `/terms`, `/delete-account`, shared `LegalPage.tsx`, footer nav links, and `sitemap.xml`.
- [x] **Remove stale `/v1/loan-products/published` fetch** (`src/lib/products.ts`).
- [x] **Full P0/P1/P2 responsiveness fixes across 12 files** — fixed `62px` Hero clip & flush Services edge at `1280px` (with Tailwind v4 `rem` media-query cascade fix `min-[75rem]:`/`min-[90rem]:`), `HowItWorks` Step 02 vertical overflow at `1024px`, `SiteFooter` padding at `1024px–1124px`, anchor `scroll-margin-top`, `mailto:` wrapping, and `MobileMenu` scroll/Escape/outside-click dismiss.
- [x] **Verified**: `eslint` (0 errors; 13 pre-existing `<img>` warnings), `typecheck` (0 errors), `vitest` (`27/27` passed), `build:static` prerendered 5 routes cleanly with zero new `[TBC]` literals.
- [ ] **Update legacy E2E specs** (`apps/website/e2e/shell.spec.ts`, `mock-backend.mjs`) referencing removed `/signin`, `/signup`, and `/v1/loan-products/published` routes — *Wave 2*
- [ ] **Fill `[TBC]` legal identifiers** (`src/content/legal.ts`: `umraLicence`, `companyNumber`, `pdpoRegistration`, `ratesAsOf`) — **Human checkpoint**

---

## D. Flutter Mobile App (`app/`)

- [x] **Strip prohibited Google Play personal-loan permissions** (`app/android/app/src/main/AndroidManifest.xml`).
- [x] **Wire `key.properties`-based Android release signing** (`app/android/app/build.gradle.kts`, `app/android/key.properties.example`, `app/.gitignore`).
- [x] **Wire `OfferReviewScreen` decline action to backend API** (`borrow_flow.dart`, `borrow_api.dart`, `sync.dart`, `router.dart`, plus `lw_feedback.dart` `GoRoute` navigator fix) — verified with 7 tests in `test/api/offer_decline_test.dart`.
- [x] **Add 12 GoRouter deep-link & backwards-compatible redirect aliases** — verified with 13 tests in `test/router_redirects_test.dart`.
- [x] **Audit `app/test/failures/` golden diffs** — confirmed all 36 pre-existing PNGs were stale committed artifacts from earlier `--update-goldens` runs.
- [x] **Fix P0/P1/P2 responsiveness issues across 31 files** (`lw_widgets.dart`, `lw_feedback.dart`, `auth/`, `home/`, `borrow/`, `loans/`, `repay/`, `verify/`, `about/`, `account/`, `checks/`, `help/`, `ai/`, `notifications/`, `legal/`).
  - Verified: `flutter analyze` **0 issues**; `flutter test` **69/69 passed** (`audit/o3_accept.png` visually reviewed and refreshed for the responsive scrollable `showOfferSheet`).
- [ ] **Clean pre-existing committed `app/test/failures/` PNGs if desired, and add a multi-viewport `test/responsiveness_test.dart` sweep** (320×568, 360×640, 390×844, 768×1024, 1.5× text scale, keyboard insets) — *Wave 2*
- [ ] **Build & test APK on emulator / Appetize.io** (`Medium_Phone_API_36.1` local, or `@appetize/cli` / `@mobilenext/mobile-mcp` online once `API_BASE_URL` and token are provided).
- [ ] **Complete remaining UMRA / Play Store UI disclosures** — *Wave 2 / Human checkpoint*
  - True APR (including fees), interest basis, and total cost of credit on pre-agreement and offer review.
  - Licensed legal entity, UMRA licence number, PDPO number, and business address in onboarding footer & About screen (UMRA 11(2), 19.1).
  - Unbundled, unticked consent checkboxes with tappable links to approved legal texts; tappable Terms/Privacy links on sign-in.
  - Complaints ticket category, 30-day resolution promise, and UMRA escalation contact; real support contacts replacing placeholders.
  - Recovery-agent disclosure at loan grant (UMRA 15.1(f)) and guarantor/reference contact confirmation or removal (UMRA 20(3)).
  - Receipt `paid from` fix (show `payment.pay_from` / card method instead of `loan.pay_to`).
  - Publish MTN MoMo / Airtel Money USSD merchant codes for offline repayment, and card-checkout deep-link return.
  - KYC step-back navigation & photo retake after rejection; credit-profile draft save & `profileIncomplete` stage; rejection reason display.
  - PIN/biometric step-up on binding offer acceptance; update `docs/work-items/APP-REBUILD-001-figma-app.md` status table.

---

## E. Cloud, Operations & Repo Hygiene

- [x] **Update outdated root `README.md` and `docs/api/mvp-contract.md`**.
- [ ] **Verify Cloud Scheduler job** (`POST /internal/jobs/run` every 5 min with `X-Jobs-Secret`) — **Human checkpoint / Ops**
- [ ] **Verify Secret Manager entries** (`DATABASE_URL`, `KYC_ENCRYPTION_KEY` + offline backup, `PHONE_CODE_SECRET`, `JOBS_SECRET`, `SMTP_*`, `AFRICASTALKING_*`) — **Human checkpoint / Ops**
- [ ] **Verify Cloud SQL backups, restore drill, monitoring, and alerting** — **Human checkpoint / Ops**
- [ ] **Clean up retired leftover build dirs** (`apps/borrower-web/`, `mobileapp/`) after confirming nothing references them — *Wave 2*
- [ ] **Complete `backend/config/knowledge/` articles** once `GAPS.md` business items are decided — *Wave 2 / Human checkpoint*
- [ ] **Independent security/penetration review & staging E2E soak test** (synthetic borrowers only) — *Pre-launch*

---

## F. Mandatory Human Checkpoints (`AGENTS.md` — Do NOT Automate)

- [ ] **Lending policy & pricing**: Replace placeholder level ladder, limits, interest rates, processing fees, late fees (`backend/config/dev-seed-limit-policy.json`), SLA/offer validity (`backend/config/origination.json`), and draft reason codes via the staff console (maker-checker).
- [ ] **Compliance & legal sign-off**: Counsel approval of `docs/legal/*` (remove `DRAFT` banners & `[TBC]`), UMRA licence number, company registration number, PDPO registration number, DPO details, whether fees count toward the 2.8%/month cap (Legal Notice No. 21 of 2024), data retention periods, data residency (Cloud SQL `africa-south1` / `europe-west1` vs DPPA 2019), and early-repayment interest rebate rules.
- [ ] **Google Play personal-loan policy decision**: Resolve conflict between ADR 0027 (7–30 day weekly repayment loans) and Google Play's ≥61-day minimum repayment rule; complete Play Console Financial Features declaration, Data Safety form, and store listing (max APR + representative example).
- [ ] **Production credentials & live provider enablement**: Approve and provision live credentials for payouts (`LENDING_PAYOUTS_APPROVED=1`), Africa's Talking SMS (live sender/username), GnuGrid CRB, ioTec Verify/Pay or Flutterwave, FCM push, and SMTP.
- [ ] **Release merges & deployments**: Explicit approval to merge `feature/app-feedback` to protected `main` and deploy to production Cloud Run / Firebase Hosting / Play Store.
