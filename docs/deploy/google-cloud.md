# Deploying LendWise on Google Cloud

Hosting decision: [ADR 0020](../adr/0020-hosting-on-google-cloud.md). Cloud Run services run in
`europe-west1` (which supports free native Cloud Run custom domain mappings without an idle Load
Balancer) and connect to Cloud SQL (`lend-514711:africa-south1:lendwise-db`).

Custom domains on `goodisonparkservices.com` (DNS managed in VivaWebHost SPanel):

- Website (Firebase Hosting, site `lend-514711`): `https://lendwise.goodisonparkservices.com` (`CNAME` → `lend-514711.web.app.`)
- Backend API (Cloud Run `lendwise-api`, `europe-west1`): `https://api.lendwise.goodisonparkservices.com` (`CNAME` → `ghs.googlehosted.com.`)
- Staff Console (Cloud Run `lendwise-admin`, `europe-west1`): `https://admin.lendwise.goodisonparkservices.com` (`CNAME` → `ghs.googlehosted.com.`)
- Domain mailboxes (SPanel): `no-reply@goodisonparkservices.com`, `support@goodisonparkservices.com`, `dpo@goodisonparkservices.com` (SMTP `mail.goodisonparkservices.com`, port `587`, `STARTTLS`).

The runbook names every setting but never contains a value. Deployments and production
credentials need explicit human approval (AGENTS.md, "Human checkpoints").

## Backend API (Cloud Run)

The API (`backend/`) runs as the `lendwise-api` Cloud Run service, built from
[`backend/Dockerfile`](../../backend/Dockerfile) by `.github/workflows/deploy.yml`. The entrypoint
runs `migrate` and serves `create_production_app` on `$PORT`.

Set these on the service (console > **Edit & deploy new revision** > Variables & Secrets, or
`gcloud run services update lendwise-api --update-env-vars ...`). Secrets belong in Secret Manager,
not in the workflow file.

| Name | Required | Value |
| --- | --- | --- |
| `DATABASE_URL` | yes | Supabase session pooler URL with `?sslmode=require`. |
| `KYC_ENCRYPTION_KEY` | yes | Fernet key, generated once; back it up. |
| `BORROWER_PORTAL_URL`, `ADMIN_PORTAL_URL` | yes | Public portal URLs, used in email and invite links. |
| `SMTP_USER`, `SMTP_PASSWORD` | yes | Gmail address and app password for verification email. |
| `NOTIFY_SMS` | for SMS | `africastalking`. |
| `AFRICASTALKING_USERNAME` | for SMS | The Africa's Talking application username (`lendwise`). |
| `AFRICASTALKING_API_KEY` | for SMS | The application API key. Messages carry no sender ID, so they go out from Africa's Talking's default sender. |
| `PHONE_CODE_SECRET` | for phone sign-in | 32+ random characters (`openssl rand -hex 32`); texted codes are off without it. |
| `JOBS_SECRET` | for scheduled jobs | Long random string. `POST /internal/jobs/run` answers `404` while it is unset. |
| `PUBLIC_API_URL` | for card repayments | The API's public URL, so the card checkout can return to `/v1/payments/card/return`. |

**Scheduled jobs.** Production never runs the job loop in-process. Create a **Cloud Scheduler**
job that calls `POST https://<api-host>/internal/jobs/run` every 5 minutes with the header
`X-Jobs-Secret: <JOBS_SECRET>` (ADR 0012, ADR 0020). Without it, offer expiry, reminders and the
outbox relay do not run — queued SMS are never sent.

**SMS checks after a deploy.** `POST /v1/auth/phone/code` with a real number should return `202`
and the phone should receive an SMS. A `401` from Africa's Talking means the API key or the app
username is wrong; a missing key makes the production app refuse to start.

## Admin console (Cloud Run)

The staff console (`apps/admin-web`) runs as a container built by
[`apps/admin-web/Dockerfile`](../../apps/admin-web/Dockerfile): Next.js `output: "standalone"`
(switched on by `NEXT_OUTPUT=standalone` inside the image, so the OpenNext Cloudflare build is
unchanged), Node 22 slim, non-root user `node`, `node server.js`.

Build from the **repository root** (the app uses npm workspace packages; the root
`.dockerignore` keeps `node_modules`, `.git`, `mobileapp`, `backend/.venv` and build outputs out
of the context):

```bash
docker build -f apps/admin-web/Dockerfile -t lendwise-admin .
docker run --rm -p 3901:8080 -e BACKEND_URL=http://host.docker.internal:8019 \
  --add-host=host.docker.internal:host-gateway lendwise-admin
# http://localhost:3901/signin
```

The build needs internet access: `next/font/google` downloads IBM Plex Sans during `next build`.
A failed download fails the build ("Error while requesting resource"); rerun it.

The browser never calls the backend: route handlers under `/api/...` and server components call
`BACKEND_URL` from the server (`src/lib/server/backend.ts`) and keep the staff session token in
the httpOnly cookie `lw_staff_session`. The console holds no secrets.

| Name | When | Value |
| --- | --- | --- |
| `BACKEND_URL` | runtime, **required** | Base URL of the backend service, no trailing slash, e.g. the `lendwise-api` Cloud Run URL. Unset falls back to `http://localhost:8000`, which does not exist in the container. |
| `PORT` | runtime | Set by Cloud Run. The image defaults to `8080`. |
| `HOSTNAME` | runtime | Baked in as `0.0.0.0` so the server listens on all interfaces. Do not override. |
| `NODE_ENV` | runtime | Baked in as `production`: the session cookie is marked `Secure`, so the console must be served over HTTPS (Cloud Run is; `http://localhost` also works in browsers). |

Cloud Run settings: container port `8080`, health check path `/signin`, allow unauthenticated
invocations (staff sign in on the console itself), minimum instances `0`. The state-changing
proxy routes compare the `Origin` host with `X-Forwarded-Host` or `Host`; Cloud Run passes the
service or custom-domain host through, so no extra setting is needed.

## Website

The public website (`apps/website`) is one page with no route handlers, server actions, cookies
or request headers; the contact form is a client-side `mailto:` link. It therefore ships as a
**static export on Firebase Hosting** (no server, no Cloud Run, free tier / pay per GB served).
Config: `apps/website/firebase.json` and `apps/website/.firebaserc` (default project
`lend-514711`).

What a static build changes compared with the Cloudflare Worker build (`npm run cf:build`, which
still works and still renders per request):

- `BORROWER_PORTAL_URL` (Sign in / Apply links) and `BACKEND_URL` (published loan products) are
  read **once at build time** and frozen into the HTML. Changing the portal URL, or publishing new
  products or prices, needs a rebuild and redeploy.
- If the backend cannot be reached during the build (3-second timeout), the page is built with the
  placeholder pricing from `src/content/pricing.ts`, as the Worker does at runtime. Build with the
  live API reachable.

### Build

From the repository root (npm workspaces):

```bash
npm ci
export BORROWER_PORTAL_URL=https://<borrower-portal-host>   # required: the build fails on localhost links
export BACKEND_URL=https://<api-host>                         # live published products
npm run build:static --workspace website
```

`build:static` runs the `[TBC]` placeholder check, `LENDWISE_STATIC_EXPORT=1 vite build`
(`next.config.ts` switches to `output: "export"`), then `scripts/check-static-export.mjs`, which
fails if `index.html`/`404.html` are missing, Google Fonts were not self-hosted, or the HTML links
to `http://localhost`. Output: `apps/website/dist/client`.

For a local preview only: `LENDWISE_ALLOW_PLACEHOLDERS=1 LENDWISE_ALLOW_LOCALHOST=1`.

### Preview locally

```bash
cd apps/website
npx firebase-tools emulators:start --only hosting --project lend-514711   # http://127.0.0.1:5000
```

### Deploy

`firebase.json` has a `predeploy` hook that runs `npm run build:static`, so a deploy always
uploads a fresh build made with the variables in your shell:

```bash
cd apps/website
npx firebase-tools login            # once
BORROWER_PORTAL_URL=https://<borrower-portal-host> \
BACKEND_URL=https://<api-host> \
  npx firebase-tools deploy --only hosting --project lend-514711
```

Served at `https://lend-514711.web.app` (and `.firebaseapp.com`). Add a custom domain in the
Firebase console (Hosting > Add custom domain); certificates are managed by Firebase.

Hosting rules (`firebase.json`):

| Path | Cache-Control |
| --- | --- |
| `/_next/static/**` (content-hashed JS, CSS, fonts) | `public, max-age=31536000, immutable` |
| `/images/**`, `/figma/**`, `/icon.svg` (not hashed) | `public, max-age=86400` |
| `/`, `*.html`, `*.txt` (pages, RSC payload) | `public, max-age=0, must-revalidate` |

All responses also carry `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy: strict-origin-when-cross-origin` and HSTS. Clean URLs are on (`/index.html`
redirects to `/`), and unknown paths get `404.html` with status 404. Vinext's Cloudflare-only
files (`_headers`, `vinext-client-entry-manifest.json`, dotfiles) are not uploaded.

Rollback: Firebase console > Hosting > release history > Rollback.
