# admin-web: LendWise staff console

Next.js 16 (App Router), TypeScript, Tailwind v4 and shadcn/ui. The staff portal for applications, ID checks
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

The console is being rebuilt on [shadcn/ui](https://ui.shadcn.com) (MIT; the components are
copied into `src/components/ui/`) following `docs/design/admin-redesign-plan.md`, in the style
of the references in `docs/design/references/`: a light canvas, a white sidebar whose current page
is a filled deep-green pill, white cards with 16 px radii and soft shadows, small grey labels and
bold numbers. Phase 1 rebuilt sign-in, the shell, Home and the shared blocks below; the feature
pages still use the older components (`src/components/{Stats,ListParts,Chips,StateViews,Modal}.tsx`)
until phase 2 rebuilds them.

- **Colours.** Every colour is a CSS variable in `src/app/globals.css`: the shadcn set
  (`--background`, `--primary`, `--sidebar`, ...) mapped to navy `#07213C` / `#1A2E44` and mint
  `#22D172`, plus `--brand-deep` (a deep green from the mint, for the current page and the hero
  card) and `--status-*` (five status tones). Light and dark follow the `dark` class that
  `lib/theme.ts` sets before first paint; the theme is chosen in the account menu
  (`lib/use-theme.ts`). The legacy tokens at the end of the file go once phase 2 is done.
- **Logo.** `public/brand/` holds the LendWise mark from `mobileapp/assets/brand` (navy for light
  surfaces, green for dark ones); `components/app/BrandMark.tsx` picks the right one, and
  `src/app/icon.svg` is the favicon.
- **Shell.** `components/shell/AppSidebar.tsx` (shadcn `sidebar`: six sections from `lib/nav.ts`
  filtered by role, collapsible to icons with Ctrl/Cmd+B, remembered in the `lw_sidebar` cookie
  that the `(console)` layout reads on the server, a sheet below 768 px) and
  `components/shell/AppHeader.tsx` (menu toggle, breadcrumbs from `lib/nav.ts`, search with
  Ctrl/Cmd+K, notifications). The account menu (name, roles, theme, sign out) is in the sidebar
  footer.
- **Fonts and icons.** IBM Plex Sans via `next/font`; [Lucide](https://lucide.dev) icons (ISC).
- **Adding a shadcn component.** `npx shadcn@4.23.0 add <name>` from this folder. The CLI's
  `radix-nova` style imports `cn` from the `cn` package and may add it to `package.json`: change
  the import to `@/lib/utils` and drop the dependency (we keep `clsx` + `tailwind-merge`). Pin any
  new dependency exactly.
- **Motion.** Only the support inbox and Reports still use [Motion](https://motion.dev) (under
  `MotionConfig reducedMotion="user"`); the shell has none.

**Credits.** The paper-plane send button (`components/support/SendButton.tsx`) adapts an idea from
[Uiverse.io](https://uiverse.io) (MIT licence); the file carries an attribution comment.

## Building pages

Build every page from these blocks in `src/components/app/` (each in its own file) and the shadcn
components in `src/components/ui/`. Use plain words ("Late payers", "Money not sent", "Waiting too
long") and show only what the person's roles allow (`lib/roles.ts`, `lib/servicing.ts`); the
backend still enforces every rule.

| Block | Use it for |
| --- | --- |
| `PageHeader` | The top of a list or settings page: one `h1`, a sentence saying what the page is for, actions on the right (one primary). |
| `DataTable` | Every list. shadcn Table + TanStack Table: search, a "Filter" button with dropdown filters, sortable headers (`aria-sort`), client paging (`paging={{ mode: "client" }}`) or server paging (`mode: "server"`, cursor APIs pass `hasNextPage`), skeleton rows while `loading`, `error` with Retry, a designed empty state and "Clear search and filters" when nothing matches. `statusColumn()` and `statusOptions()` add a status column and its filter; `PersonCell` shows initials + name + a grey line; right-align money with `meta: { className: "text-right" }`; hide minor columns on phones with `meta: { className: "hidden md:table-cell" }`; `rowHref` makes the whole row clickable (keep a real link in the first cell). |
| `StatusBadge` | Any status pill. `kind` + `status` for application, identity, loan, payment and chat statuses (plain labels in `STATUS_LABELS`), or `tone` + `label` for anything else. Five tones, AA in both themes; the label always says what the colour means. |
| `StatCard` | One figure: small grey label, bold number, optional icon, a small badge the data supports (never an invented change), a hint line and one action button. `value={null}` shows a skeleton. |
| `HeroCard` | The one dark deep-green card on a page for its most important figure (Home's "Lent out"). |
| `WorkCard` | One piece of work as a compact card: title, reference and date, amount, status pill; the card is a link. |
| `ActivityTimeline` | A dated list of what happened, grouped by Today / Yesterday / date (Kampala time). |
| `BarChart` | A soft bar chart (pale bars, one highlighted in brand green) with a summary and a hidden table for screen readers. Keep charts rare. |
| `ConfirmDialog` | Every action that changes something: shadcn AlertDialog with the action named in the title and on the button; `onConfirm` may be async (spinner, stays open until done); `destructive` for actions that cannot be undone; focus goes back to the opener. |
| `EmptyState` | "Nothing here" with one next step. |
| `ErrorState` | A failed load: the message, Retry, or "Sign in again" after a 401. |
| `DetailLayout` | A record page: back link, title + status, grey meta line, actions, then tabs (`tabs=[{ value, label, count, content }]`) of `DetailCard`s with `DetailList` label/value pairs. |
| `notify` | Toasts (sonner) for action results: `notify.success("Application approved")`, `notify.error("Couldn't approve", failure)`. Use the button's verb; a form error also shows next to its field. |

Layout rules: pages sit in the shell's `<main>` (max 80 rem wide, 16 px gutters on phones); use
`grid gap-4`/`gap-6` between cards and `gap-8` between sections; one density per page; 360 px
wide must work without sideways scrolling. Tests live next to the code (`*.test.tsx`, Testing
Library + axe via `src/test/axe.ts`); `src/test/render.tsx` wraps components in the signed-in
staff member and the tooltip provider.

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
