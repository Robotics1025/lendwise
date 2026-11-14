# ADR 0020: Host LendWise on Google Cloud

- Status: Proposed
- Date: 2026-11-14
- Supersedes: the Cloudflare hosting parts of [ADR 0019](0019-admin-on-nextjs-opennext.md)
  (decisions 2 and 3). The staff console stays on Next.js.

## Context

The backend, the staff console and the website run on Cloudflare Workers (the backend in a
Cloudflare Container), with Supabase Postgres as the database (docs/deploy/cloudflare.md). Phone
sign-in and push notifications already use Firebase, which is a Google Cloud project. The client
has Google Cloud credits, and traffic is low and bursty, so services should cost nothing when idle.

## Decision

1. The backend (`backend/Dockerfile`), the staff console (`apps/admin-web/Dockerfile`, Next.js
   `output: "standalone"`) and the website run as containers on **Cloud Run in `africa-south1`**,
   scaling to zero.
2. **Cloud Scheduler** calls `POST /internal/jobs/run` on the backend every 5 minutes with the
   header `X-Jobs-Secret` (ADR 0012), replacing the `*/5 * * * *` cron trigger of the `lendwise-api` Worker.
3. Secrets (database URL, jobs secret, provider keys) live in **Secret Manager** and are mounted
   into the Cloud Run services as environment variables.
4. **Firebase** stays the provider for phone authentication and FCM push, in the same Google Cloud
   project.
5. **Supabase Postgres** stays the database; this decision moves compute only.
6. The OpenNext Cloudflare build of the console is kept until cut-over, so either host can serve it.

## Consequences

- One provider for hosting, identity and push: one console, one billing account, one set of IAM
  roles, and the credits apply.
- Services scale to zero; the first request after idle pays a cold start.
- The database is outside Google Cloud, so backend-to-database calls cross providers; region
  choice for Supabase matters for latency.
- After cut-over, the Cloudflare Workers (`lendwise-api`, `lendwise-admin`, `lendwise-website`),
  `wrangler.jsonc`, `open-next.config.ts` and `infrastructure/cloudflare/` can be removed.
- Runbook: docs/deploy/google-cloud.md.
