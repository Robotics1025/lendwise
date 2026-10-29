# Cloudflare Workers: later (needs Workers Paid and Next.js 16)

**Status: not in use.** LendWise is hosted on Render with Supabase ([render.md](render.md)). This
page records what moving the three Next.js apps to Cloudflare Workers will take once the account
is upgraded. Nothing in the repository is set up for Cloudflare today.

## Why not now

- **Next.js version.** The OpenNext adapter (`@opennextjs/cloudflare` 1.20.x) refuses to build
  Next.js 15.5.28: "not supported by the Next.js team". It offers a
  `--dangerouslyUseUnsupportedNextVersion` override, which we do not use. It supports Next.js
  16.4.1 and later, so the apps must move to Next 16 first.
- **Worker size.** Workers on the Free plan are capped at 3 MiB compressed, and on the paid plan
  at 10 MiB. A Next.js app with its server runtime is likely to exceed 3 MiB, so plan on
  **Workers Paid**.
- **Backend.** Cloudflare Containers, which would run the FastAPI image, is also a Workers Paid
  feature. The backend can stay on Render while the apps move.

## What was prepared and then removed

A first attempt added these to each app, then removed them until the upgrade:

- `@opennextjs/cloudflare` and `wrangler` devDependencies;
- a `wrangler.jsonc` and an `open-next.config.ts`;
- `cf:build`, `cf:preview` and `cf:deploy` scripts.

To recreate them:

1. Upgrade `next` and `eslint-config-next` to 16.4.1 or later in all three apps and fix any
   breaking changes. Run lint, typecheck, vitest, the e2e suites and `next build`.
2. In each app, run `npm install -D @opennextjs/cloudflare wrangler --workspace <app>`.
3. Add a `wrangler.jsonc` to each app with:
   - `"main": ".open-next/worker.js"`;
   - `"compatibility_flags": ["nodejs_compat", "global_fetch_strictly_public"]` and a recent
     `compatibility_date`;
   - `"assets": { "directory": ".open-next/assets", "binding": "ASSETS" }`;
   - a `WORKER_SELF_REFERENCE` service binding to the Worker's own name;
   - `"keep_vars": true`, so a deploy keeps the variables set in the dashboard.
4. Name the Workers `lendwise-website`, `lendwise-portal` and `lendwise-admin`.
5. Add `open-next.config.ts` with `export default defineCloudflareConfig({})`. To cache pages,
   also add an R2 bucket and `r2IncrementalCache`.
6. Add the scripts `"cf:build": "opennextjs-cloudflare build"` and
   `"cf:preview": "npm run cf:build && opennextjs-cloudflare preview"`.
7. Exclude `.open-next` and `.wrangler` in `tsconfig.json`, `eslint.config.mjs` and `.gitignore`,
   and add `.dev.vars` to `.gitignore`.
8. Measure each Worker's compressed size with `npx wrangler deploy --dry-run --outdir <dir>`,
   which needs no login. Compare it against the 10 MiB limit.

## Variables on Workers

The variable names are the same as on Render ([render.md](render.md), "Environment variables per
service").

- **Runtime variables** become Worker vars or secrets. Under `nodejs_compat`, `process.env` is
  filled from them, so changing one needs no rebuild:
  - `BACKEND_URL` (all three apps);
  - `BORROWER_PORTAL_URL` (website);
  - `WEBSITE_URL` (portal).
- **Build-time variables** must be set wherever `cf:build` runs, on your machine or in CI:
  - `NEXT_PUBLIC_FIREBASE_*` (portal);
  - `LENDWISE_ALLOW_PLACEHOLDERS` (website).

## Changes already made that carry over

- The website renders per request (`force-dynamic`). `BORROWER_PORTAL_URL` is therefore read at
  runtime instead of being frozen into prerendered HTML.
- The proxy routes' same-origin check takes the host from the first `X-Forwarded-Host` value,
  then `Host` (the custom domain or `*.workers.dev` host), then the request URL.
- Session cookies are `Secure` in production builds, both when set and when cleared.
- `global_fetch_strictly_public` requires `BACKEND_URL` to be a public `https://` URL. The Render
  API URL is one.

## Backend on Cloudflare Containers (optional, later)

- Write a small Worker with `@cloudflare/containers`:
  - a `Container` subclass with `defaultPort = 8000` and `sleepAfter` set to a few minutes;
  - a Durable Object binding;
  - `containers: [{ class_name, image: "<path>/backend/Dockerfile" }]` in its `wrangler.jsonc`.
- Pass the backend variables in as Worker secrets through `envVars`.
- Keep `KYC_STORAGE=postgres`, because container disks are ephemeral.
- Run migrations as a separate step (`docker run ... migrate`) instead of `MIGRATE_ON_START`.

## Firebase

In Firebase, open **Authentication > Settings > Authorized domains**. Add each Worker's custom
domain, plus any `*.workers.dev` host people sign in on. The steps are the same as in
[render.md](render.md).
