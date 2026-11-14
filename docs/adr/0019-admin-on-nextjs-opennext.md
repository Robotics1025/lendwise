# ADR 0019: The staff console runs on Next.js with OpenNext

- Status: Proposed
- Date: 2026-11-12
- Hosting (decisions 2 and 3) superseded by [ADR 0020](0020-hosting-on-google-cloud.md).

## Context

The three web apps were written with the Next.js App Router API and built with vinext, a
reimplementation of Next.js on Vite for Cloudflare Workers (see docs/deploy/cloudflare.md).
The product owner wants the staff console on Next.js itself, so it can use the Next.js
ecosystem (React component libraries made for Next.js, Next.js tooling and documentation)
without vinext's gaps. The deployment notes already named OpenNext with Next.js 16.4.1 or
later as the fallback.

## Decision

1. `apps/admin-web` depends on `next` 16.4.5 and builds with `next build`.
2. It deploys to Cloudflare Workers with OpenNext (`@opennextjs/cloudflare` 1.20.16):
   `npm run cf:build` writes `.open-next/`, and `wrangler.jsonc` points `main` at
   `.open-next/worker.js` and the assets at `.open-next/assets`. The Worker name, flags and
   `BACKEND_URL` variable are unchanged, so the console keeps its URL.
3. `infrastructure/cloudflare/deploy.sh` deploys an app with an `open-next.config.ts` from its
   `wrangler.jsonc`, and the vinext apps as before.
4. Tests run against the real `next/*` modules; vinext and its shims are removed from the admin.
5. The borrower portal and the website stay on vinext for now. Moving them is a separate
   decision.

## Consequences

- Versions are pinned exactly; upgrade Next.js and OpenNext together and rerun the e2e suite.
- OpenNext requires Next.js 16.4.5 or later on the 16 line.
