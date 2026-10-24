# admin-web: Loan Officer Portal

Next.js 15 (App Router) + TypeScript + Tailwind v4 portal for loan officers to review and decide
loan applications (Uganda, UGX). Standalone npm project; dev server on **port 3001**.

## Run

```bash
cp .env.example .env.local   # set BACKEND_URL if the API is not on http://localhost:8000
npm install
npm run dev                  # http://localhost:3001
```

1. Open `/dev/sign-in` and enter a loan officer id (**DEV ONLY**, see below).
2. On the home page, enter an application id to open it.
3. Enter a reason (min 10 chars), choose Approve or Reject, review the confirmation summary, confirm.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run lint` | ESLint (next/core-web-vitals + typescript) |
| `npx tsc --noEmit` / `npm run typecheck` | Type check (includes Playwright specs) |
| `npm run build` | Production build |
| `npx vitest run` / `npm test` | Unit/component tests (Vitest + Testing Library, jsdom) |
| `npm run test:e2e` | Playwright (starts `next dev`; first run `npx playwright install chromium`) |

## Architecture

```
browser ──► /api/* (Next.js route handlers, server) ──► BACKEND_URL/v1/...
             injects X-Dev-Actor-Id / X-Dev-Actor-Roles from httpOnly cookie
```

- **The browser never calls the backend.** `src/lib/api-client.ts` only calls this app's
  `/api/applications/...` routes. `src/lib/backend.ts` (`server-only`) adds auth headers.
- Proxy routes validate the application id, require `Idempotency-Key` (8-128 printable chars) on
  decisions, whitelist the body to `{outcome, reason}`, and never forward client-supplied auth headers.
- **Dev auth** (`/dev/sign-in`, `/api/dev-session`): stores the officer id in an `httpOnly`,
  `SameSite=Strict` cookie. The proxy sends it with role `loan_officer`. This is unverified
  identity, labelled DEV ONLY in the UI, and disabled when `NODE_ENV=production` unless
  `ADMIN_ENABLE_DEV_AUTH=true`. Replace with real OIDC/session auth before any real use.

### Decision UX rules

- Amount formatted with `Intl.NumberFormat("en-UG", {currency: "UGX"})`; the decimal string is
  never used for arithmetic in the browser. Times shown in EAT (Africa/Kampala).
- Reason required, 10-1000 chars (trimmed) client-side; backend enforces 1-1000.
- Confirmation dialog summarises application, actor, outcome and reason. Focus is trapped, Esc
  cancels, focus starts on "Go back" and returns to the opener.
- **Idempotency:** one key is generated per confirmed attempt (`resolveAttempt` in
  `src/lib/decision.ts`). On a transient failure (network / 5xx) the attempt is kept and
  "Retry" or re-confirming the identical decision reuses the same key. Changing outcome or
  reason creates a new key (reusing a key with a different payload would be an idempotency conflict).
- **409:** the app is re-fetched and the existing decision record is shown with a notice,
  instead of a generic error.
- **422** (e.g. officer deciding own application): backend `detail` is shown; no retry offered.
- Decided applications render a read-only decision record (actor, reason, time) with no actions.
- Status messages go through an `aria-live="polite"` region.

## Tests

- `src/lib/decision.test.ts`: reason validation, key generation bounds, key reuse vs new key.
- `src/components/ApplicationReview.test.tsx`: validation blocks submission, confirmation summary
  and Esc, success, key reuse on retry, new key on changed reason, disabled-while-pending,
  decided state has no action buttons, 409 re-fetch, 422 handling.
- `src/components/ConfirmDialog.test.tsx`: focus trap.
- `e2e/decision.spec.ts`: full approve flow with `page.route` mocking the `/api` proxy routes
  (no backend needed).

## API contract gaps / open questions

1. **No list/queue endpoint.** Officers can only open applications by id. The home page shows a
   clearly labelled "Review queue - Coming soon" placeholder. Needed: e.g.
   `GET /v1/loan-applications?status=submitted&cursor=...` with keyset pagination.
2. **422 error code mismatch.** The brief says `business_rule_violation`; the backend currently
   maps `DomainError` to `domain_rule_violation`. The UI shows `detail` regardless of code.
3. **FastAPI validation 422s** (e.g. bad `Idempotency-Key` header, body schema) return
   `{"detail": [...]}` without the `error` envelope. The client falls back to a generic message.
4. **409 has several codes** (`state_conflict`, `idempotency_conflict`, `conflict`). The UI
   re-fetches on any 409 and shows the decision if one exists; otherwise shows `detail`.
5. **No borrower/applicant details** (name, income, KYC status, affordability) in
   `ApplicationView`; officers currently decide from amount/term/product only.
6. **No officer identity/profile endpoint** and no real auth; dev headers only.
7. Whether a replayed request with the same `Idempotency-Key` after success returns 200 with the
   stored view (assumed) or 409 is not documented; the UI handles both.
