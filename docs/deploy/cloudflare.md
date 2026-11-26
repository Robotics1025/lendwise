> **Retired (2026-11-26).** LendWise no longer runs on Cloudflare; the Workers were deleted and the
> deploy scripts removed. Hosting is Google Cloud Run (ADR 0020). Kept for history only.

# Deploying LendWise on Cloudflare Workers (Workers Paid) with Supabase

> **2026-11-12:** the web borrower portal (`apps/borrower-web`, Worker `lendwise-portal`) is retired.
> Borrowers sign up, verify and borrow in the mobile app; the website's calls to action open the app's
> store listing. `deploy.sh` no longer builds or deploys the portal. Sections below that mention the
> portal are history.

This is the runbook for the Cloudflare account on **Workers Paid**. All four parts of LendWise run
as Workers on `workers.dev` subdomains, and Supabase Postgres holds the data:

| Worker | What | Source | URL (subdomain `<sub>`) |
| --- | --- | --- | --- |
| `lendwise-api` | FastAPI backend in a Cloudflare Container, behind a small Worker | `infrastructure/cloudflare/api/`, `backend/Dockerfile` | `https://lendwise-api.<sub>.workers.dev` |
| `lendwise-website` | Public site | `apps/website` | `https://lendwise-website.<sub>.workers.dev` |
| `lendwise-portal` | Borrower portal | `apps/borrower-web` | `https://lendwise-portal.<sub>.workers.dev` |
| `lendwise-admin` | Staff console | `apps/admin-web` | `https://lendwise-admin.<sub>.workers.dev` |

The account's subdomain is `lendwise`, so the API is `https://lendwise-api.lendwise.workers.dev`.
All four Workers were first deployed on 2026-10-30 with `infrastructure/cloudflare/deploy.sh`.

The runbook names every setting but never contains a value. Deployments and production
credentials need explicit human approval (AGENTS.md, "Human checkpoints").

## How the Next.js apps run on Workers: vinext (portal, website) and OpenNext (admin)

Since ADR 0019 the staff console (`apps/admin-web`) is built with real Next.js (16.4.5) and
deployed with OpenNext (`@opennextjs/cloudflare` 1.20.16): `npm run cf:build --workspace
admin-web` writes `.open-next/`, and `npx wrangler deploy` (from `apps/admin-web`) uses
`wrangler.jsonc`. The section below still describes the portal and the website.


**Decision: vinext** (`vinext` 1.4.0, Vite 8, `@cloudflare/vite-plugin`), not OpenNext.

Cloudflare's guidance for Next.js on Workers is vinext. vinext reimplements the Next.js API on Vite
and builds a Worker directly; the app code keeps importing `next/*`. The rule for this migration
was to use vinext if it supports everything the apps need, and OpenNext with Next.js 16.4.1 or
later otherwise. `vinext check` passed for all three apps (89 to 91 %; the only findings were
`__dirname` in ESLint and e2e helper files, and the dev-only `webpack` option). Each feature was
then checked on the Worker build:

| Feature | Where | Result on vinext |
| --- | --- | --- |
| App Router, route groups | all apps | Works. |
| `@modal` parallel slot with `(.)apply` intercepting route | portal | Works: the apply overlay e2e tests pass on `wrangler dev`. |
| Route handlers proxying to `BACKEND_URL` with `cookies()` and `headers()` | portal, admin | Works, including multipart uploads. |
| Session cookies `Secure`, `HttpOnly`, `SameSite=Lax`, also when cleared | portal, admin | Works (`process.env.NODE_ENV` is `production` in the build). |
| Same-origin check (`Origin` against `X-Forwarded-Host`, then `Host`) | portal, admin | Works: cross-site POST 403, forwarded host honoured. |
| `next/font/google` (IBM Plex Sans, Plus Jakarta Sans) | all apps | Self-hosted at build time. If the download fails, vinext silently falls back to Google's CDN, so `cf:build` fails instead (below). |
| `next/image` | none | Not used by the apps (ID images are plain `<img>` from the proxy). |
| `force-dynamic` pages, server components reading env at runtime | all apps | Works: `BACKEND_URL`, `WEBSITE_URL` and `BORROWER_PORTAL_URL` are read per request from Worker vars. |
| Middleware | admin | Works. |
| Firebase client SDK popup sign-in | portal | Builds; `NEXT_PUBLIC_FIREBASE_*` are inlined into the browser bundle at build time. Popup sign-in needs the Worker host in Firebase's authorised domains. |

Differences from `next build` that needed a change:

- **404 on unknown URLs (portal).** vinext renders a route miss inside the layouts of the `/`
  route. In the portal that is the `(portal)` group layout, which redirected signed-out visitors
  to `/signin` instead of answering 404. Fixed with `app/global-not-found.tsx` and
  `experimental.globalNotFound`.
- **ESLint.** `eslint-config-next` loads its parser from the `next` package, which the apps no
  longer install. `eslint.shared.mjs` uses the same plugins and rules with the typescript-eslint
  parser. `eslint-plugin-react-hooks` 7 is limited to the two rules used before; its React
  Compiler rules flag existing code and are a separate change.
- **Tests.** Vitest 4 (Vite 8). `next/*` resolves to vinext's shims in Vitest. Playwright runs
  against the Worker build under `wrangler dev`.
- **React 19.3.1**, as vinext requires.

Why not OpenNext: it would have meant upgrading to Next.js 16.4 in all three apps and running
`next build` plus an adapter, while vinext needed only the changes above. vinext is young
(1.x, "under active development" upstream). If a blocking vinext bug appears, OpenNext with
Next.js 16.4.1 or later is the fallback; never use OpenNext's unsupported-version flag.

Worker sizes (compressed, `wrangler deploy --dry-run`, limit 10 MiB on Workers Paid):

| Worker | Upload | gzip |
| --- | --- | --- |
| `lendwise-api` | 55.5 KiB | 13.9 KiB (plus the container image) |
| `lendwise-website` | 964.8 KiB | 292.9 KiB |
| `lendwise-portal` | 1482.1 KiB | 418.1 KiB |
| `lendwise-admin` | 1417.6 KiB | 391.5 KiB |

### App scripts

Each app has:

- `npm run cf:build`: `vite build`, then `infrastructure/cloudflare/check-app-build.mjs`. The
  check fails when `dist/server/wrangler.json` is missing or when Google Fonts were not
  self-hosted. Downloaded font files are cached in `.vinext/fonts`, so rerun the build.
- `npm run cf:preview`: build, then `wrangler dev` on the Worker build (local, no login). Pass the
  runtime vars, for example `npm run cf:preview -- --port 8790 --var BACKEND_URL:http://localhost:8799`.
- `npm run cf:deploy`: build, then `wrangler deploy --config dist/server/wrangler.json`.

`dev`, `build`, `start`, `lint`, `typecheck`, `test` and `test:e2e` keep their meaning. The build
output is `dist/` (`dist/client` static assets, `dist/server` the Worker and its generated
`wrangler.json`). On hosts whose IPv6 is broken, Node's fetch times out: export
`NODE_OPTIONS=--dns-result-order=ipv4first` (deploy.sh does).

## The backend Container

`infrastructure/cloudflare/api/` holds the `lendwise-api` Worker:

- `wrangler.jsonc`: a `containers` entry (`image: ../../../backend/Dockerfile`, build context
  `backend/`, `instance_type: basic` = 1/4 vCPU and 1 GiB, `max_instances: 1`), the
  `durable_objects` binding `API` to the `LendwiseApi` class, its migration, and the fixed vars.
- `src/index.ts`: `LendwiseApi extends Container` with `defaultPort = 8000` and
  `sleepAfter = "15m"`. Every request, including `/healthz` and `/readyz`, goes to one named
  instance (`primary`). A sleeping container is started with a 300-second port timeout, so
  `MIGRATE_ON_START` migrations fit. If it cannot start, the Worker answers 503
  `backend_unavailable` with `Retry-After: 10`.
- **Env and secrets reach the container through `envVars`.** A container does not see the
  Worker's bindings. The `LendwiseApi` constructor copies the Worker's vars and secrets into
  `this.envVars`, which the Container class passes as the process environment when it starts
  the container. Only the names in `CONTAINER_ENV_NAMES` are copied; `PORT` is always `8000`. A
  changed secret takes effect at the next container start (deploy, or wake after sleep).

Checked locally without a login: `tsc`, `wrangler deploy --dry-run`, and `wrangler dev` running
the real container against a throwaway Postgres (`/healthz` 200, `/readyz` 200 after migrating,
`/v1/me` 401).

## Settings per Worker and container

Names only. Values live in `infrastructure/cloudflare/secrets.env` on the deploying machine
(gitignored; copy `secrets.example.env`) and in the team password manager.

### lendwise-api (Worker, passed into the container)

| Name | Kind | Set by | Notes |
| --- | --- | --- | --- |
| `DATABASE_URL` | secret | `secrets.env` | Supabase session pooler, port 5432, `?sslmode=require` ([format](render.md#supabase-connection-string)). Required. |
| `KYC_ENCRYPTION_KEY` | secret | `secrets.env` | Fernet key, generated once ([render.md](render.md), step 2). Required. Never change it. |
| `SMTP_USER` | secret | `secrets.env` | Gmail sending address. Required. |
| `SMTP_PASSWORD` | secret | `secrets.env` | Gmail app password. Required. |
| `SMTP_FROM` | secret | `secrets.env` | Optional. |
| `FIREBASE_PROJECT_ID` | secret | `secrets.env` | Optional; Google sign-in answers 503 without it. |
| `KYC_REQUIRE_SELFIE`, `INTEREST_CAP_MONTHLY` | secret | `secrets.env` | Optional; client decisions, backend defaults otherwise. |
| `JOBS_SECRET` | secret | `secrets.env` | Long random string (e.g. `openssl rand -hex 32`). The cron trigger (every 5 minutes) sends it to `POST /internal/jobs/run`; without it scheduled jobs are skipped and the route answers 404. Note: the cron wakes the container every 5 minutes, so it no longer sleeps. |
| `FCM_SERVICE_ACCOUNT_JSON` | secret | `secrets.env` | Optional. Firebase service account key (JSON) for push notifications; with it push uses FCM, otherwise push is off. A production credential: a human creates and stores it. |
| `NOTIFY_PUSH`, `NOTIFY_SMS`, `NOTIFY_EMAIL` | secret | `secrets.env` | Optional channel overrides (ADR 0012). Defaults: push `fcm` when the key is set, SMS `off` (no provider yet), email `smtp`. `fake` is refused in production. |
| `BORROWER_PORTAL_URL` | var | deploy `--var` | The portal URL (email links). Required. |
| `ADMIN_PORTAL_URL` | var | deploy `--var` | The admin URL (invite links). Required. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_STARTTLS` | var | `wrangler.jsonc` | `smtp.gmail.com`, `587`, `true`. |
| `KYC_STORAGE` | var | `wrangler.jsonc` | `postgres`: ID images in Supabase, encrypted. Container disks are ephemeral. |
| `MIGRATE_ON_START` | var | `wrangler.jsonc` | `1`: `migrate` runs before the server on each container start. |
| `WEB_CONCURRENCY`, `DATABASE_POOL_SIZE`, `DATABASE_MAX_OVERFLOW` | var | `wrangler.jsonc` | `1`, `3`, `2`. |

Never set `LENDING_ENV` or `LENDING_SEED_DEMO`.

### lendwise-website

| Name | When | Set by |
| --- | --- | --- |
| `BACKEND_URL` | runtime var | deploy `--var` (API URL) |
| `BORROWER_PORTAL_URL` | runtime var | deploy `--var` (portal URL) |
| `LENDWISE_ALLOW_PLACEHOLDERS` | build | `secrets.env`. Empty for a public launch: the build fails while `[TBC]` legal placeholders remain. `1` only for a private preview. |

### lendwise-portal

| Name | When | Set by |
| --- | --- | --- |
| `BACKEND_URL` | runtime var | deploy `--var` |
| `WEBSITE_URL` | runtime var | deploy `--var` |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` | build | `secrets.env`. Public by design; a change needs a redeploy. |

### lendwise-admin

| Name | When | Set by |
| --- | --- | --- |
| `BACKEND_URL` | runtime var | deploy `--var` |

The app Workers hold no secrets. Their runtime vars are passed with `--var` on every deploy, and
`keep_vars` is off, so the deploy is the source of truth: a value edited in the dashboard is
replaced by the next deploy. To use a custom domain, set `API_URL`, `WEBSITE_URL`, `PORTAL_URL`
or `ADMIN_URL` in `secrets.env`.

## Order of operations

Prerequisites: Node 22, Docker running (the backend image is built locally and pushed to
Cloudflare's registry), a clone of the repository, and the steps 1 to 3 of
[render.md](render.md#order-of-operations) (Supabase project and `DATABASE_URL`, KYC key, Gmail
account).

1. **API token.** In the Cloudflare dashboard, create an API token for the account with
   *Workers Scripts: Edit*, *Containers: Edit*, *Workers Observability: Edit* and
   *Account Settings: Read*. Export it in the shell, never on a command line:
   ```bash
   export CLOUDFLARE_API_TOKEN='...'     # from the password manager
   export CLOUDFLARE_ACCOUNT_ID='...'
   ```
2. **workers.dev subdomain.** Open *Workers & Pages* once in the dashboard so the account has one
   (`lendwise`).
3. **Secrets file.**
   ```bash
   cp infrastructure/cloudflare/secrets.example.env infrastructure/cloudflare/secrets.env
   ```
   Fill it in. Format: `NAME=value` per line, no quotes, no `export`.
4. **Migrate and seed from your machine** (optional, since the container migrates on start):
   ```bash
   cd backend
   export DATABASE_URL='<Supabase session pooler URL>'
   env -u PYTHONPATH uv run python -m lending.main migrate
   env -u PYTHONPATH uv run python -m lending.main seed-placeholder-products
   ```
5. **Deploy, in this order** (one command does all four, or name them one at a time):
   ```bash
   infrastructure/cloudflare/deploy.sh               # api, portal, admin, website
   infrastructure/cloudflare/deploy.sh api           # or one at a time
   infrastructure/cloudflare/deploy.sh website
   infrastructure/cloudflare/deploy.sh portal
   infrastructure/cloudflare/deploy.sh admin
   ```
   The script reads the subdomain, computes the four URLs, uploads the API secrets with
   `wrangler deploy --secrets-file` (a temporary 0600 JSON file, deleted on exit), passes the
   URLs as `--var`, builds each app with `cf:build` (retried for the font download), deploys it,
   and prints the URLs. It never prints a secret value.
6. **Check the backend.** `https://lendwise-api.lendwise.workers.dev/healthz` answers
   `{"status":"ok"}` and `/readyz` answers `{"status":"ready"}`. The first request after idling
   wakes the container (about 10 seconds plus migrations). A 503 from `/readyz` names the reason:
   `database_unavailable` (check `DATABASE_URL`) or `migrations_pending`.
7. **Backend URLs.** `BORROWER_PORTAL_URL` and `ADMIN_PORTAL_URL` are set on `lendwise-api` by the
   `api` deploy (step 5). After changing a portal's domain, run `deploy.sh api` again.
8. **Firebase authorised domains.** Firebase console > *Authentication > Settings > Authorized
   domains > Add domain*: add `lendwise-portal.lendwise.workers.dev` (and any custom domain).
   Keep `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` as `<project>.firebaseapp.com`, and set
   `FIREBASE_PROJECT_ID` for the API to the same project. If the API key is restricted in Google
   Cloud console > Credentials, allow the portal host as an HTTP referrer.
9. **First admin**, from your machine against Supabase:
   ```bash
   cd backend
   export DATABASE_URL='<Supabase session pooler URL>'
   export ADMIN_PORTAL_URL='https://lendwise-admin.lendwise.workers.dev'
   env -u PYTHONPATH uv run python -m lending.main create-staff --email <admin email> --name "<Full Name>" --roles admin
   ```
   It prints a one-time set-password link, valid for 72 hours (also emailed when `SMTP_USER` and
   `SMTP_PASSWORD` are exported). Treat it like a password.
10. **Smoke test** as in [render.md, "Checks after a deploy"](render.md#checks-after-a-deploy),
    with the `workers.dev` URLs. To restart the backend for the ID-photo check, redeploy
    `lendwise-api` or wait for it to sleep (15 minutes idle).

### Changing one secret by hand

`wrangler secret put` reads the value from the terminal (it is not echoed) and uses
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the environment:

```bash
cd infrastructure/cloudflare/api
npx wrangler secret put DATABASE_URL
npx wrangler secret put KYC_ENCRYPTION_KEY
npx wrangler secret put SMTP_USER
npx wrangler secret put SMTP_PASSWORD
npx wrangler secret put SMTP_FROM            # optional
npx wrangler secret put FIREBASE_PROJECT_ID  # optional
```

A secret change creates a new Worker version; the container sees it at its next start.

### Deploy commands without the script

```bash
export NODE_OPTIONS=--dns-result-order=ipv4first
# API (Worker + container)
cd infrastructure/cloudflare/api && npm ci
npx wrangler deploy --secrets-file <secrets.json> \
  --var BORROWER_PORTAL_URL:https://lendwise-portal.lendwise.workers.dev \
  --var ADMIN_PORTAL_URL:https://lendwise-admin.lendwise.workers.dev
# Apps (from the repository root, after `npm ci`)
npm run cf:build --workspace website      # LENDWISE_ALLOW_PLACEHOLDERS=1 only for a preview
(cd apps/website && npx wrangler deploy --config dist/server/wrangler.json \
  --var BACKEND_URL:https://lendwise-api.lendwise.workers.dev \
  --var BORROWER_PORTAL_URL:https://lendwise-portal.lendwise.workers.dev)
NEXT_PUBLIC_FIREBASE_API_KEY=... NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=... \
  NEXT_PUBLIC_FIREBASE_PROJECT_ID=... NEXT_PUBLIC_FIREBASE_APP_ID=... \
  npm run cf:build --workspace borrower-web
(cd apps/borrower-web && npx wrangler deploy --config dist/server/wrangler.json \
  --var BACKEND_URL:https://lendwise-api.lendwise.workers.dev \
  --var WEBSITE_URL:https://lendwise-website.lendwise.workers.dev)
npm run cf:build --workspace admin-web
(cd apps/admin-web && npx wrangler deploy \
  --var BACKEND_URL:https://lendwise-api.lendwise.workers.dev)
```

## Migrations

| What | How |
| --- | --- |
| Now | `MIGRATE_ON_START=1`: the container runs `python -m lending.main migrate` as its own step before uvicorn, on every start. A failure stops the start; the Worker answers 503. |
| Separately | `env -u PYTHONPATH uv run python -m lending.main migrate` from `backend/` with `DATABASE_URL` exported, or `docker run --rm -e DATABASE_URL lendwise-backend migrate` with the image built from `backend/`. Run it before deploying a backend change, then set `MIGRATE_ON_START` to `0` in `wrangler.jsonc` to stop migrating on start. |
| Seed, first admin, `expire-offers` | From your machine against Supabase, as in [render.md](render.md#migrations-and-seed-commands). `expire-offers` is not scheduled. |

## Rollback

- **A Worker** (any of the four): list versions and roll back with
  ```bash
  cd <app or infrastructure/cloudflare/api>
  npx wrangler deployments list
  npx wrangler rollback [<version-id>]
  ```
  For an app, run it in `apps/<app>` with `--name lendwise-<name>` (its config is generated in
  `dist/`). Rolling back `lendwise-api` returns the Worker and its container image to that
  version; the container restarts on the old image.
- **Secrets** are not versioned with rollback the same way: set the previous value with
  `wrangler secret put`.
- **Database**: roll the code back first. `/readyz` stays ready when the database is at a newer
  revision than the code, so older code runs on an additively migrated schema. Downgrade a
  migration only after reading it and taking a backup; restore a Supabase backup for damaged data.
- **Never rotate `KYC_ENCRYPTION_KEY` as part of a rollback.**

## Known gaps

1. vinext is 1.x and under active development. Keep `vinext` pinned and run all e2e suites on each
   upgrade.
2. The Render Blueprint (`render.yaml`) still builds the apps with `next build` / `next start`,
   which no longer exist in the apps. Its three app services fail on this code; remove them from
   `render.yaml` when Cloudflare takes over, or keep Render on an older commit.
3. The API is public on `workers.dev`. Sessions guard every non-public endpoint.
4. One container instance with `sleepAfter` 15 minutes: the first request after idling waits for
   a cold start. Raise `sleepAfter` or `max_instances` when traffic warrants it.
5. `expire-offers` is not scheduled (a Cron Trigger on `lendwise-api` could call it later).
6. The website's `[TBC]` legal placeholders block a public build.
