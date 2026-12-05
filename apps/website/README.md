# website: LendWise public site

Next.js 15 (App Router). Dev server on port 3002 (`npm run dev`). Pages render per request so
the portal links follow `BORROWER_PORTAL_URL` at runtime; published products are fetched from
the backend (3-second timeout, placeholder pricing as fallback).

## Deploying

Google Cloud: `npm run build:static` exports plain HTML to `dist/client` for Firebase Hosting
(`firebase.json`, project `lend-514711`). There `BACKEND_URL` and `BORROWER_PORTAL_URL` are
read at build time, not runtime. Runbook: `docs/deploy/google-cloud.md` (Website).

Previously hosted on Render as `lendwise-website` (`render.yaml`, runbook `docs/deploy/render.md`): built
from the repository root with `npm ci && npm run build --workspace website`, served with
`next start --port $PORT`.

| Variable | When | Value |
| --- | --- | --- |
| `BACKEND_URL` | runtime | The backend's public URL (`lendwise-api`). |
| `BORROWER_PORTAL_URL` | runtime | The borrower portal's URL (Sign in and Apply links). |
| `LENDWISE_ALLOW_PLACEHOLDERS` | build | Empty for a public launch: `npm run build` fails while `[TBC]` legal placeholders remain. `1` only for a private preview. |

No secrets.
