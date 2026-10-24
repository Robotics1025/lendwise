# Borrower portal (`apps/borrower-web`)

Next.js 15 (App Router) + TypeScript borrower portal for the digital lending system (Uganda, UGX).
Borrowers can apply for a loan, see an application's status and decision, and see the
applications they submitted from this browser.

> **DEV ONLY AUTHENTICATION.** Sign-in is a development stub. The borrower id you type is
> stored in an httpOnly cookie and forwarded to the backend as `X-Dev-Actor-Id` with role
> `borrower`. Nothing is verified, so anyone can act as any borrower. Do not use real
> personal or financial data, and do not deploy this beyond a developer machine until real
> authentication replaces it.

## Run

```bash
cd "apps/borrower-web"
npm install
# backend (separate terminal), from backend/:
#   LENDING_ENV=development uvicorn lending.main:create_dev_app --factory --app-dir src
npm run dev            # http://localhost:3000
```

Open http://localhost:3000. You are sent to **Log in**; choose **Sign up** to create an account
(Google or email), confirm your email, finish the three onboarding steps, then apply.
Without SMTP configured, the backend prints the confirmation link in its log.

## Environment variables

| Variable          | Default                 | Where       | Purpose |
| ----------------- | ----------------------- | ----------- | ------- |
| `BACKEND_URL`     | `http://localhost:8000` | server only | Base URL of the FastAPI backend. Never exposed to the browser. |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` | unset | browser | Firebase web config for "Continue with Google". Public by design. If unset, the Google button is shown disabled. |

Put local values in `.env.local` (gitignored). No secrets are used in client code.

The session cookie `lw_session` is httpOnly, `SameSite=Lax`, and `Secure` in production builds.

## Architecture

- **Browser never calls the backend.** Route handlers under `src/app/api/` proxy to
  `BACKEND_URL` and send the session as `Authorization: Bearer` from the httpOnly cookie:
  - `POST /api/auth/{signup,login,verify-email,resend-verification,google,logout}`: account and
    session routes; login/verify/google move the token into the cookie and return only `{ me }`.
  - `POST /api/onboarding` → `POST /v1/me/onboarding` (name, mobile money number, consents).
  - `POST /api/loan-applications` → `POST /v1/loan-applications` (forwards `Idempotency-Key`).
  - `GET /api/loan-applications/{id}` → `GET /v1/loan-applications/{id}`.
  - `GET /api/me/loan-applications?cursor&limit` → `GET /v1/me/loan-applications` (Home).
  - `GET /api/reason-codes` → `GET /v1/reason-codes` (only `borrower_text` is shown; general
    wording is used when the backend refuses, since the contract lists it as staff-only).
  - State-changing proxy routes reject cross-origin requests (Origin check) in addition to
    the `SameSite=Lax` cookie. Backend timeouts map to 504, unreachable backend to 502.
- **Money:** amounts are strings/BigInt end to end. The form formats with thousands
  separators but sends a plain integer string (`"500000"`). Display uses
  `Intl.NumberFormat('en-UG', {style:'currency', currency:'UGX', maximumFractionDigits:0})`.
  See `src/lib/money.ts`.
- **Idempotency:** `src/lib/idempotency.ts`. One `crypto.randomUUID()` key per submission
  attempt, reused for every retry of the same payload (network error, 5xx, 408/409/429).
  A new key is minted when the payload changes, after success, or after a definitive 4xx
  (including `idempotency_conflict`). Submit is disabled, and guarded synchronously, while pending.
- **Product limits** (`src/lib/product.ts`) mirror the backend's **dev fixture**
  (personal-loan v1, UGX 100,000–5,000,000, 1–12 months). They are not lending policy;
  the UI says so and the backend validates authoritatively. Rates and fees are not shown
  here: they come from the approved product version at offer stage.

## Known limitations

- Loans and Pay are navigation slots with an honest empty state until loan servicing exists.
- No product catalogue endpoint: product bounds are duplicated from the backend fixture.
- Status is not pushed; use **Refresh status**.

## Scripts

```bash
npm run lint         # ESLint (next/core-web-vitals + typescript)
npm run typecheck    # tsc --noEmit
npm test             # Vitest + Testing Library unit/component tests
npm run build        # production build
npm run test:e2e     # Playwright; starts `npm run dev`; proxy routes are mocked with page.route
                     # first time: npx playwright install chromium
```

The e2e specs run at 1280 px and 360 px, run axe-core (WCAG 2.2 AA) on each screen and save
screenshots to `e2e/screenshots/`. If port 3000 is taken by another app, run
`PORT=3110 npx playwright test`.
