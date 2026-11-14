# Deploying LendWise on Google Cloud

Hosting decision: [ADR 0020](../adr/0020-hosting-on-google-cloud.md). Services run on Cloud Run in
`africa-south1`; Supabase Postgres stays the database.

The runbook names every setting but never contains a value. Deployments and production
credentials need explicit human approval (AGENTS.md, "Human checkpoints").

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
