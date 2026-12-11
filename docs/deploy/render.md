# Deploying LendWise on Render (Free plan) with Supabase

Four Render web services on the Free plan, defined in [`render.yaml`](../../render.yaml), and a
Supabase Postgres database.

> **Superseded by Cloudflare Workers** ([cloudflare.md](cloudflare.md)). The apps now build with
> vinext for Workers and no longer contain `next build` / `next start`, so the three app services
> in `render.yaml` fail on this code. The `lendwise-api` service (Docker) still works. The
> Supabase, email, Firebase and migration sections below still apply on Cloudflare.

The runbook names every setting but never contains a value. Secrets stay in Render's
environment settings and in the team password manager.

Deployments and production credentials need explicit human approval (AGENTS.md, "Human
checkpoints"). Before step 1, answer the open client question on who owns the production
accounts and where data may live (docs/client-questions.md, "Hosting and data location").

## What runs where

| Render service | What | Runtime | Health check |
| --- | --- | --- | --- |
| `lendwise-api` | FastAPI backend, `backend/Dockerfile` (`lending.main:create_production_app`) | Docker | `/healthz` |
| `lendwise-website` | Public site, `apps/website` | Node 22, `next start` | `/` |
| `lendwise-portal` | Borrower portal, `apps/borrower-web` | Node 22, `next start` | `/signin` |
| `lendwise-admin` | Staff console, `apps/admin-web` | Node 22, `next start` | `/signin` |

- The browser never calls the backend. Each Next.js app proxies `/api/...` to `BACKEND_URL` on
  the server and keeps the session token in an httpOnly cookie.
- The Next.js apps are npm workspaces. Render installs from the repository root (`npm ci`) and
  builds one workspace (`npm run build --workspace <app>`). This was checked from a clean clone:
  all three build with exactly the commands in `render.yaml` and serve with
  `next start --port $PORT`.
- The backend refuses to start while a required setting is missing, and lists every missing
  name. It stores everything in Supabase: accounts, applications, limits, loan products, and the
  encrypted ID images (`KYC_STORAGE=postgres`). Render Free instances have no persistent disk.

## Free plan caveats

- **Sleep.** A Free web service spins down after 15 minutes without traffic. The next request
  waits about a minute while it starts again. Each service sleeps on its own:
  - The first visit after idling can be slow twice, once for the app and once for the backend.
  - The portals give up on the backend after 15 seconds and show "The lending service did not
    respond in time. Try again." (504). A retry after the backend wakes succeeds.
  - The website gives up after 3 seconds and shows placeholder pricing until the backend is up.
- **750 instance-hours per month, shared by the whole workspace.** Four services that never sleep
  would use about 2,900 hours. Only sleeping keeps them inside the allowance. When the hours run
  out, every Free service in the workspace is suspended until the next month. Do not add uptime
  pings to keep them awake.
- **No pre-deploy command, no shell, no one-off jobs, no cron jobs** on Free.
  - Migrations: `MIGRATE_ON_START=1` makes the container run `migrate` as its own step before
    the server starts.
  - Seeding, the first admin and `expire-offers` run from your own machine against the Supabase
    URL (steps 4, 5 and 9).
- **One instance per service**, and no private networking into Free services. That is why the
  service URLs are entered by hand (step 6).
- Build minutes and bandwidth count against the workspace's monthly allowance.
- Treat the Free plan as a demo or pilot environment. For real borrowers, move `lendwise-api` to
  a paid instance (no sleep, pre-deploy migrations, shell). See [Moving off Free](#moving-off-free).

## Order of operations

1. **Supabase project.**
   - Create the project in Frankfurt (`eu-central-1`, the region next to Render's Frankfurt).
   - Set a strong database password and store it in the password manager.
   - Build `DATABASE_URL` as in [Supabase connection string](#supabase-connection-string).
2. **KYC encryption key.** Generate it once for the life of the system and keep it in two places
   (the password manager and an offline copy). Losing it makes every stored ID image
   unreadable, and changing it later does the same.
   ```bash
   cd backend
   env -u PYTHONPATH uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```
3. **Gmail sending account** ([Email](#email-gmail)). Without SMTP the backend refuses to start,
   because verification and invite links must never end up in logs.
4. **Migrate and seed from your machine** (optional before the first deploy, because the
   container also migrates on start; required again before each deploy if you turn
   `MIGRATE_ON_START` off):
   ```bash
   cd backend
   export DATABASE_URL='<Supabase session pooler URL>'   # from the password manager
   env -u PYTHONPATH uv run python -m lending.main migrate
   env -u PYTHONPATH uv run python -m lending.main seed-placeholder-products
   ```
   - `seed-placeholder-products` publishes two PLACEHOLDER products and the placeholder borrowing
     limit policy, recorded as `system-seed` / `system-seed-approver`. It prints a warning and
     does nothing for anything that already exists.
   - The products are `quick-loan` (7, 14 or 30 days, single payment) and `personal-loan`
     (1 to 12 months).
   - They are not approved lending policy. Replace them in the staff console with
     client-approved terms before real borrowers apply.
   - Without the seed, the site falls back to placeholder pricing and no one can apply until
     staff publish a product and a limit policy.
5. **Create the Blueprint.**
   - In Render, go to **New > Blueprint**, pick the repository and branch, and Render reads
     `render.yaml`.
   - Render asks once for every `sync: false` value. Fill in the secrets and Firebase values now.
   - For the URL variables, enter a placeholder such as `https://example.invalid` for now; step 6
     fixes them.
   - For `LENDWISE_ALLOW_PLACEHOLDERS`, see the [website table](#lendwise-website).
6. **Wire the service URLs.** Each service's public URL appears on its page
   (`https://<name>-<suffix>.onrender.com`, or your custom domain). Set:
   - `lendwise-api`: `BORROWER_PORTAL_URL` = portal URL, `ADMIN_PORTAL_URL` = admin URL.
   - `lendwise-website`: `BACKEND_URL` = API URL, `BORROWER_PORTAL_URL` = portal URL.
   - `lendwise-portal`: `BACKEND_URL` = API URL, `WEBSITE_URL` = website URL.
   - `lendwise-admin`: `BACKEND_URL` = API URL.

   These are read at runtime, so saving them restarts the service without a rebuild.
   `render.yaml` cannot wire them with `fromService`: Render only exposes private-network host
   and port that way, and Free services cannot receive private traffic.
7. **Check the backend.**
   - `https://<api>/healthz` answers `{"status":"ok"}`.
   - `https://<api>/readyz` answers `{"status":"ready"}`. A 503 names the reason:
     `database_unavailable` (check `DATABASE_URL`) or `migrations_pending`.
8. **Firebase authorised domains** for the portal ([below](#firebase-authorised-domains)).
9. **Create the first admin from your machine** (Free plan has no shell). Set `ADMIN_PORTAL_URL`
   so the link points at the hosted console:
   ```bash
   cd backend
   export DATABASE_URL='<Supabase session pooler URL>'
   export ADMIN_PORTAL_URL='https://<admin URL>'
   env -u PYTHONPATH uv run python -m lending.main create-staff --email <admin email> --name "<Full Name>" --roles admin
   ```
   - It prints a one-time set-password link that is valid for 72 hours. With
     `SMTP_USER`/`SMTP_PASSWORD` exported it is also emailed.
   - Treat the link like a password.
10. **Smoke test** ([Checks after a deploy](#checks-after-a-deploy)).

Pushing to the Blueprint's branch redeploys only the services whose files changed
(`buildFilter` in `render.yaml`).

## Environment variables per service

`sync: false` means Render asks for the value when the Blueprint is created and never overwrites
it later. Change those values in each service's **Environment** tab. "Build" variables are
compiled into the app, so changing one needs **Manual Deploy > Deploy latest commit**.
"Runtime" variables only need the restart that saving triggers.

### lendwise-api

| Name | In render.yaml | Secret | Where the value comes from |
| --- | --- | --- | --- |
| `DATABASE_URL` | `sync: false` | yes | Supabase > Connect > Session pooler, plus `?sslmode=require` ([format](#supabase-connection-string)). Required. |
| `KYC_ENCRYPTION_KEY` | `sync: false` | yes | Generated once (step 2). Required. Never change it. |
| `BORROWER_PORTAL_URL` | `sync: false` | no | `lendwise-portal`'s public URL (step 6). Required. Used in email links. |
| `ADMIN_PORTAL_URL` | `sync: false` | no | `lendwise-admin`'s public URL (step 6). Required. Used in invite links. |
| `SMTP_USER` | `sync: false` | no | The Gmail address ([Email](#email-gmail)). Required. |
| `SMTP_PASSWORD` | `sync: false` | yes | That account's Gmail app password. Required. |
| `SMTP_FROM` | `sync: false` | no | Optional From address; leave empty to use `SMTP_USER`. |
| `FIREBASE_PROJECT_ID` | `sync: false` | no | Firebase console > Project settings > Project ID. Optional; Google sign-in answers 503 without it. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_STARTTLS` | `smtp.gmail.com`, `587`, `true` | no | Gmail defaults. |
| `NOTIFY_SMS` | `africastalking` | no | Turns SMS on. Africa's Talking's default sender is used; no sender ID is sent. |
| `AFRICASTALKING_USERNAME` | `lendwise` | no | The Africa's Talking application username. |
| `AFRICASTALKING_API_KEY` | `sync: false` | yes | The application's API key from the Africa's Talking dashboard. Required while `NOTIFY_SMS=africastalking`. |
| `PHONE_CODE_SECRET` | `sync: false` | yes | 32+ random characters (`openssl rand -hex 32`). Texted sign-in codes are off without it. |
| `JOBS_SECRET` | `sync: false` | yes | Long random string. Enables `POST /internal/jobs/run` for a scheduler; scheduled jobs do not run without it. |
| `PUBLIC_API_URL` | not yet | no | `lendwise-api`'s public URL. Optional; needed once card repayments are enabled (ADR 0017), since the card checkout sends borrowers back to `{PUBLIC_API_URL}/v1/payments/card/return`. Must be an absolute http(s) URL. |
| `KYC_STORAGE` | `postgres` | no | ID images in Supabase (encrypted). Keep it. |
| `MIGRATE_ON_START` | `1` | no | Runs `migrate` before the server on each start (Free plan has no pre-deploy step). |
| `WEB_CONCURRENCY` | `1` | no | Uvicorn worker processes. |
| `DATABASE_POOL_SIZE`, `DATABASE_MAX_OVERFLOW` | `3`, `2` | no | At most 5 connections, well under the session pooler's client limit. |
| `PORT` | set by Render | no | The entrypoint listens on it. |

Not set on Render: `KYC_REQUIRE_SELFIE` (default `false`, client decision),
`INTEREST_CAP_MONTHLY` (default `2.8`) and `LENDING_SEED_DEMO`. `LENDING_SEED_DEMO` seeds a fake
demo borrower; use it for demo environments only, never with real borrowers. Never set
`LENDING_ENV=development`: the production app refuses to start with it.

### lendwise-website

| Name | When | In render.yaml | Where the value comes from |
| --- | --- | --- | --- |
| `BACKEND_URL` | runtime | `sync: false` | `lendwise-api`'s public URL. |
| `BORROWER_PORTAL_URL` | runtime | `sync: false` | `lendwise-portal`'s public URL (Sign in and Apply links). |
| `LENDWISE_ALLOW_PLACEHOLDERS` | build | `sync: false` | Leave empty for a public launch: the build fails while `[TBC]` legal placeholders remain (licence numbers, company details). Set `1` only for a private preview. |
| `NODE_VERSION`, `NEXT_TELEMETRY_DISABLED` | build | `22`, `1` | Fixed. |

### lendwise-portal

| Name | When | In render.yaml | Where the value comes from |
| --- | --- | --- | --- |
| `BACKEND_URL` | runtime | `sync: false` | `lendwise-api`'s public URL. |
| `WEBSITE_URL` | runtime | `sync: false` | `lendwise-website`'s public URL (logo link on sign-in pages). |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | build | `sync: false` | Firebase console > Project settings > Your apps > Web app > config. Public by design. |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | build | `sync: false` | Same place (`<project>.firebaseapp.com`). |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | build | `sync: false` | Same place. |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | build | `sync: false` | Same place. |
| `NODE_VERSION`, `NEXT_TELEMETRY_DISABLED` | build | `22`, `1` | Fixed. |

The four `NEXT_PUBLIC_FIREBASE_*` values must be set before the portal builds. If they are added
later, redeploy the portal. Without them the "Continue with Google" button is shown disabled.

### lendwise-admin

| Name | When | In render.yaml | Where the value comes from |
| --- | --- | --- | --- |
| `BACKEND_URL` | runtime | `sync: false` | `lendwise-api`'s public URL. |
| `NODE_VERSION`, `NEXT_TELEMETRY_DISABLED` | build | `22`, `1` | Fixed. |

None of the Next.js apps holds a secret. Session tokens live only in httpOnly cookies, and the
Firebase web config is public (authorised domains control access).

## Supabase connection string

Use the **session pooler** (port 5432). It works over IPv4; Render cannot reach Supabase's
IPv6-only direct host. It also keeps one server connection per client session, so psycopg's
prepared statements work. Do not use the transaction pooler (port 6543).

```
postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres?sslmode=require
```

- `<PROJECT_REF>` is the project id; the user name is `postgres.` followed by it.
- Copy the exact host from **Connect > Session pooler**; newer projects may use `aws-1-`.
- Percent-encode special characters in the password (`@` becomes `%40`, `#` becomes `%23`).
- `postgresql://` and `postgresql+psycopg://` both work.
- `sslmode=require` encrypts the connection. For certificate verification too, add Supabase's CA
  certificate to the image and use `sslmode=verify-full&sslrootcert=<path>`.

## Email (Gmail)

The production backend fails closed: without `SMTP_USER` and `SMTP_PASSWORD` it does not start.
To send from a Gmail or Google Workspace mailbox:

1. Use a dedicated mailbox (for example `no-reply@<company domain>` on Google Workspace) rather
   than a personal account.
2. Turn on 2-Step Verification for it (Google Account > Security).
3. Create an **app password** (Google Account > Security > 2-Step Verification > App passwords).
   That 16-character value is `SMTP_PASSWORD`. The account's normal password does not work.
4. Set `SMTP_USER` to the full address. Keep the defaults `SMTP_HOST=smtp.gmail.com`,
   `SMTP_PORT=587` and `SMTP_STARTTLS=true`. Optionally set `SMTP_FROM` to a display address the
   mailbox is allowed to send as.
5. Gmail limits sending (about 500 messages a day for a personal account, more for Workspace).
   For volume, switch to a transactional provider; any SMTP server works with the same variables.

## Firebase authorised domains

Google sign-in uses Firebase Authentication popups, and Firebase only opens them for known
domains:

1. Firebase console > **Authentication > Settings > Authorized domains > Add domain**.
2. Add the portal's host, for example `lendwise-portal-xxxx.onrender.com`, plus any custom domain
   you attach later.
3. Keep `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` as `<project>.firebaseapp.com`.
4. Set `FIREBASE_PROJECT_ID` on `lendwise-api` to the same project.
5. If the API key is restricted in Google Cloud console > Credentials, allow the portal host as an
   HTTP referrer.

## Migrations and seed commands

| What | How |
| --- | --- |
| Migrate (Free plan) | Automatic: `MIGRATE_ON_START=1` runs `python -m lending.main migrate` as a separate step before the server, on every start. A failure stops the start, and Render keeps the previous deploy running. |
| Migrate (by hand, or on a paid plan) | `env -u PYTHONPATH uv run python -m lending.main migrate` with `DATABASE_URL` exported, or `docker run --rm -e DATABASE_URL <image> migrate`. On a paid plan, set `preDeployCommand: python -m lending.main migrate` and remove `MIGRATE_ON_START`. |
| Placeholder products and limit policy | `env -u PYTHONPATH uv run python -m lending.main seed-placeholder-products` (idempotent). |
| First admin | `... python -m lending.main create-staff --email E --name N --roles admin` (step 9). |
| Expire stale offers | `... python -m lending.main expire-offers`. Run it daily by hand, or from any scheduler with the database URL. Render cron jobs are not on the Free plan. |

## Checks after a deploy

1. `/healthz` and `/readyz` on `lendwise-api` both answer 200.
2. Website: **Sign in** and **Apply** point at the portal URL. The fees section shows the seeded
   products. Placeholder pricing means the backend was asleep or unreachable; reload after a
   minute.
3. Portal:
   - Sign up with email, receive the verification email, and finish onboarding.
   - Upload ID photos.
   - **Manual Deploy > Restart service** on `lendwise-api`. An officer can still open the photos,
     because they are stored in Supabase.
4. Staff console: sign in as the first admin, open the ID check queue, and invite a second staff
   member.
5. In the browser's dev tools, the session cookie shows `Secure`, `HttpOnly` and `SameSite=Lax`.

## Rollback

- **A Next.js app or the API**: in the service, **Events**, then **Rollback** on the last good
  deploy. Environment variables are kept.
- **Database**: roll the app back first.
  - `/readyz` stays ready when the database is at a newer revision than the code knows, so an
    older app version runs on an additively migrated schema.
  - Downgrade a migration (`uv run alembic downgrade <rev>`) only after reading it and taking a
    backup. Migrations 0008 and 0009 refuse to drop tables that still hold ID images or
    products.
  - For damaged data, restore a Supabase backup (daily on paid plans; point-in-time recovery on
    Pro and above).
- **Never rotate `KYC_ENCRYPTION_KEY` as part of a rollback.** Images stored under one key cannot
  be read with another.

## Moving off Free

When real borrowers arrive, change `plan` in `render.yaml` (at least for `lendwise-api`), then:

- remove `MIGRATE_ON_START` and add `preDeployCommand: python -m lending.main migrate`;
- set `healthCheckPath: /readyz` so a deploy only goes live once the database is reachable and
  migrated;
- run `create-staff` and `seed-placeholder-products` from the **Shell** tab;
- add a Render Cron Job for `expire-offers` with the same image and variables.

## Known gaps

1. The backend URL is public. Sessions guard every non-public endpoint. Consider an allow-list
   or a shared header between the portals and the API later.
2. `expire-offers` is not scheduled on the Free plan.
3. Data location (Supabase EU) and account ownership are still open client questions.
