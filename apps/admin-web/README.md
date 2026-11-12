# admin-web: LendWise staff console

Next.js 15 (App Router), TypeScript and Tailwind v4. The staff portal for applications, ID checks
(ADR 0006), loan products and staff accounts. It follows `docs/api/mvp-contract.md`. The dev server
runs on **port 3001**.

## Run

```bash
cp .env.example .env.local   # BACKEND_URL, default http://localhost:8000
npm install                  # at the repo root (npm workspaces)
npm run dev                  # http://localhost:3001
```

There is no dev sign-in. Create the first admin with the backend CLI
(`python -m lending.main create-staff …`), open the set-password link it prints, then invite
everyone else from **Staff**.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` (includes the Playwright specs) |
| `npm test` | Vitest and Testing Library (jsdom), fetch mocked |
| `npm run build` | Production build |
| `npm run test:e2e` | Playwright: builds and starts the app on **3130** against `e2e/mock-backend.mjs` on **8796** (never 3000-3002), runs at 1280 and 360 px, checks axe and sideways scroll in light and dark, and writes `e2e/screenshots/` |

## Architecture

```
browser ──► /api/* (route handlers) ──► BACKEND_URL/v1/...  Authorization: Bearer <token from lw_staff_session>
```

- **Sessions.** `/api/auth/login` and `/api/auth/set-password` move the backend `Session.token` into
  the httpOnly, SameSite=Lax cookie `lw_staff_session` and return only `{me}`. The browser never
  sees the token. `middleware.ts` sends visitors without a cookie to `/signin?next=`. The
  `(console)` layout checks the session on every request through `GET /v1/me`. An account with no
  staff role sees "This portal is for LendWise staff". `safeNext` and the token-shape rules match
  the borrower portal.
- **Proxies** (`src/lib/server/routes.ts`) do the following:
  - check that writes are same-origin;
  - validate path ids;
  - whitelist query parameters and body fields per route;
  - require an 8–128 character `Idempotency-Key` on every write;
  - map an unreachable backend to 502 or 504.
- **ID images** stream through `/api/identity-reviews/{id}/documents/{kind}`. The proxy passes only
  `image/jpeg` and sets `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
- **Idempotency** (`src/lib/idempotency.ts`). Each confirmed payload gets one key. Retries after a
  network error or 5xx reuse that key. A changed payload gets a new key.
- **Roles** (`src/lib/roles.ts`) control what the console shows. The backend still enforces every rule.

## Design

The console uses the client's chosen loan-admin layout in LendWise colours:

- a navy gradient sidebar in sections (Origination, Credit, Servicing, Service, Admin) that
  collapses to an 80 px icon rail (remembered in `localStorage` `lw-sidebar`, applied before
  first paint), with a mint pill that slides to the current page and mint count badges;
- a frosted top bar with the page name, a search box (Ctrl/Cmd+K: pages, applications by id and
  "Search customers", which opens `/customers?query=`), a day/night switch, notifications,
  settings and an account menu;
- a grey canvas; pages fade up on arrival (`(console)/template.tsx`);
- Home: count-up KPI cards for the loan book, "Today's queue" and charts; `/portfolio` shows the
  loan book on its own;
- Support (`/support`, `/support/{id}`): an inbox by status and a chat-style thread that polls
  every 5 seconds while open;
- tables with a green header row; solid stat blocks on detail pages.

Every colour is a token in `src/app/globals.css` (`--shell*`, `--tone-*`, `--table-head`,
`--block-*`, `--badge`, and at the end of the file `--sidebar-w`, `--shell-gradient`, `--topbar`,
`--chat-*`). Re-branding means editing those tokens. Shared pieces live in
`src/components/{Stats,ListParts,Chips,StateViews,Modal}.tsx` and `src/components/shell/`.

**Motion.** Sidebar, tab pills, list entrances and count-ups use [Motion](https://motion.dev)
(`motion` 14.7.1, MIT) under `MotionConfig reducedMotion="user"`; CSS animations stop under the
`prefers-reduced-motion` rule in `globals.css`. Count-ups print the exact figure from the API's
decimal string for screen readers and on the last frame.

**Credits.** The day/night switch (`components/shell/ThemeSwitch.tsx`) and the paper-plane send
button (`components/support/SendButton.tsx`) adapt ideas from [Uiverse.io](https://uiverse.io)
elements (MIT licence), rewritten with the console's tokens; each file carries an attribution
comment. Nothing is copied from Forge UI or other libraries whose licence was not verified.

## Contract notes

- The loan products screens use the backend's `ProductView` / `VersionView` (plan Task B3). These
  shapes are not in `@lendwise/api-types`, so they are mirrored in `src/lib/products.ts`.
- Identity reason codes have no endpoint. The contract list is mirrored in `src/lib/identity.ts`.
- List endpoints return no totals, so counts come from the first page (for example, "25+").

### Loans, payments, collections, customers and audit log

| Page | Reads | Commands (operations only, confirmed, Idempotency-Key) |
| --- | --- | --- |
| `/loans`, `/loans/[id]` | `GET /v1/loans`, `GET /v1/loans/{id}` | `POST /v1/loans/{id}/payout`, `POST /v1/loans/{id}/payments/{payment_id}/reconcile` |
| `/payments` | `GET /v1/payments` | reconcile (pending or unknown attempts) |
| `/collections` | `GET /v1/collections` | none |
| `/customers`, `/customers/[id]` | `GET /v1/customers`, `GET /v1/customers/{id}`, `GET /v1/loans?borrower_id=`, `GET /v1/borrowers/{id}/borrowing-limit`, `GET /v1/data-requests` | limit adjustment (credit managers, existing dialog) |
| `/audit-log` | `GET /v1/audit-log` | none |

Each page checks the same role sets as the backend (`src/lib/servicing.ts`). Gaps in the API and
how the console handles them:

- `@lendwise/api-types` lacks `method`, `reason`, `pay_from` and `checkout_url` (ADR 0015/0017);
  they are mirrored in `src/lib/servicing.ts`.
- `GET /v1/loans` has no paging, only `limit` (≤ 200): the console loads the newest 200 and pages
  in the browser. "Overdue" is not a backend status: it is `active` with `days_overdue > 0`.
- No borrower names on loan, payment or collection rows and no batch lookup: names for the rows on
  screen come from `GET /v1/customers/{id}` (at most 25 at a time, cached). Searching loans by
  name, phone or NIN goes through `GET /v1/customers?query=` and then `GET /v1/loans?borrower_id=`.
- `GET /v1/payments` has no `method` filter: method filters the loaded rows.
- No staff read of a borrower's saved payment methods: the profile shows the primary number and
  the numbers they repaid from.
- `GET /v1/loan-applications` cannot filter by borrower: a customer's applications appear only
  through their loans (same id); refused or expired applications are not listed.
- `GET /v1/data-requests` cannot filter by borrower: the profile reads up to 200 and filters.
- No endpoint sends a payment reminder by hand, so Collections has no reminder button.

## Deploying

Hosted on Render as `lendwise-admin` (`render.yaml`, runbook `docs/deploy/render.md`): built from
the repository root with `npm ci && npm run build --workspace admin-web`, served with
`next start --port $PORT`.

| Variable | When | Value |
| --- | --- | --- |
| `BACKEND_URL` | runtime | The backend's public URL (`lendwise-api`). |

No secrets: the staff session lives only in the httpOnly, `Secure` (production) cookie
`lw_staff_session`.
