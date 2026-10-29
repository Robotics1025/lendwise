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

- a fixed navy sidebar with accordion submenus, a solid mint active block and mint count badges;
- a navy top bar with Ctrl/Cmd+K search, notifications, settings and an account menu;
- a grey canvas;
- KPI cards with tinted icon tiles;
- tables with a green header row;
- solid stat blocks on detail pages.

Every colour is a token in `src/app/globals.css` (`--shell*`, `--tone-*`, `--table-head`,
`--block-*`, `--badge`). Re-branding means editing those tokens. Shared pieces live in
`src/components/{Stats,ListParts,Chips,StateViews,Modal}.tsx` and `src/components/shell/`.

## Contract notes

- The loan products screens use the backend's `ProductView` / `VersionView` (plan Task B3). These
  shapes are not in `@lendwise/api-types`, so they are mirrored in `src/lib/products.ts`.
- Identity reason codes have no endpoint. The contract list is mirrored in `src/lib/identity.ts`.
- List endpoints return no totals, so counts come from the first page (for example, "25+").

## Deploying

Hosted on Render as `lendwise-admin` (`render.yaml`, runbook `docs/deploy/render.md`): built from
the repository root with `npm ci && npm run build --workspace admin-web`, served with
`next start --port $PORT`.

| Variable | When | Value |
| --- | --- | --- |
| `BACKEND_URL` | runtime | The backend's public URL (`lendwise-api`). |

No secrets: the staff session lives only in the httpOnly, `Secure` (production) cookie
`lw_staff_session`.
