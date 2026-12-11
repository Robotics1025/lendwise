# LendWise backend

Python 3.12, managed with `uv`. See the repository `CLAUDE.md` for the full command list and
`docs/api/mvp-contract.md` for the API.

```bash
uv sync
uv run pytest && uv run ruff check . && uv run ruff format --check . && uv run mypy
```

## Run the dev API

```bash
docker compose -f ../infrastructure/docker-compose.dev.yml up -d --wait
export LENDING_ENV=development
export DATABASE_URL=postgresql+psycopg://lending:lending-dev@127.0.0.1:55432/lending
uv run alembic upgrade head
uv run uvicorn lending.main:create_dev_app --factory --reload
```

Configuration lives in `backend/.env` (see `.env.example`; never commit real values).
`LENDING_SEED_DEMO=1` adds a fake demo borrower and demo applications. It never creates staff
accounts or any account with a known password.

Borrowing limits (ADR 0007): on first start the dev app publishes a PLACEHOLDER limit policy
(`config/dev-seed-limit-policy.json`, author `system-seed`, approver `system-seed-approver`), so
every borrower starts at UGX 100,000 and applications above their limit get
`422 amount_above_limit`. The products in `config/dev-seed-products.json` ("Personal loan",
months; "Quick loan", days) are placeholders too. `INTEREST_CAP_MONTHLY` (default `2.8`) blocks
publishing a product above that monthly rate. Run `alembic upgrade head` after pulling: migration
0006 renames `term_months` to `term` + `term_unit`, and 0007 adds the `credit` schema.

## Production app and container

`lending.main:create_production_app` is the production factory: no development headers, nothing
seeded unless `LENDING_SEED_DEMO=1` (demo environments only), ID images in PostgreSQL by default
(`KYC_STORAGE=postgres`, table `identity.document_blobs`, still Fernet-encrypted). It refuses to
start, listing every problem, unless `DATABASE_URL`, `KYC_ENCRYPTION_KEY`, `BORROWER_PORTAL_URL`,
`ADMIN_PORTAL_URL`, `SMTP_USER` and `SMTP_PASSWORD` are set and valid. `/healthz` never touches
the database; `/readyz` answers 503 until the database is reachable and migrated to head.

SMS is optional: set `NOTIFY_SMS=africastalking` with `AFRICASTALKING_USERNAME` and
`AFRICASTALKING_API_KEY`. Messages are sent without a sender ID, so Africa's Talking delivers
them from its default sender. Texted sign-in codes (ADR 0034) also need `PHONE_CODE_SECRET`
(32+ characters). Scheduled jobs (reminders, offer expiry, outbox relay) only run when a
scheduler calls `POST /internal/jobs/run` with `X-Jobs-Secret: <JOBS_SECRET>`; in development,
`LENDING_JOBS_LOOP=1` runs them on a background thread instead.

Migrations are a separate step, never run on start:

```bash
uv run python -m lending.main migrate          # same as: uv run alembic upgrade head
```

Loan products are stored in PostgreSQL (schema `loan_products`, migration 0009) whenever
`DATABASE_URL` is set. The production app seeds nothing; to publish the PLACEHOLDER product
(`quick-loan`: 61, 75 or 90 days, one payment by the end of the term) and the
placeholder limit policy, as `system-seed` / `system-seed-approver`, run once:

```bash
uv run python -m lending.main seed-placeholder-products   # idempotent; prints a warning
```

They are not approved lending policy: replace them in the staff console before real borrowers.

The container (`Dockerfile`, build context `backend/`) runs the production app on `$PORT`
(default 8000) as a non-root user; any other argument runs a `lending.main` command instead:

```bash
docker build -t lendwise-backend .
docker run --rm --env-file prod.env lendwise-backend migrate
docker run --rm --env-file prod.env -p 8000:8000 lendwise-backend
```

If Docker Hub is unreachable, pass a mirror: `--build-arg PYTHON_IMAGE=mirror.gcr.io/library/python:3.12-slim-bookworm`.
Hosting runbook (Render Free plan + Supabase; Cloudflare later):
`docs/deploy/render.md` (`docs/deploy/cloudflare.md` for the later move).

## Staff accounts: create the first admin

Staff (admins, loan officers, auditors and the rest) sign in to the admin portal with
`POST /v1/auth/login`. There is no public staff sign-up, so create the first admin from the
command line, against the same database the API uses:

```bash
cd backend
export DATABASE_URL=postgresql+psycopg://lending:lending-dev@127.0.0.1:55432/lending
export ADMIN_PORTAL_URL=http://localhost:3001   # default; where the link points
uv run alembic upgrade head
uv run python -m lending.main create-staff --email admin@example.com --name "First Admin" --roles admin
```

The command creates an unverified staff account and prints a one-time link,
`{ADMIN_PORTAL_URL}/set-password?token=…`. It also emails the link (with SMTP configured; in
development without `SMTP_PASSWORD` the email is only logged). Open the link, choose a password
(10 to 128 characters), and you are signed in. The link works once and expires after 72 hours.
Treat the printed link like a password, and do not paste it into shared logs.

From then on, the admin invites everyone else in the admin portal (`POST /v1/staff`).
`--roles` takes a comma-separated list of staff roles: `loan_officer`, `credit_manager`,
`product_manager`, `product_approver`, `operations`, `auditor`, `admin`.

Recovery: running `create-staff` again for an existing, active staff email prints a fresh link
(older links stop working) and leaves the roles unchanged. Using the link replaces the password and
signs out that person's other sessions. A borrower's email is refused.

Rules worth knowing:

- Staff sessions last 12 hours and do not slide. Borrower sessions slide over 30 days.
- An admin cannot remove their own `admin` role or deactivate themselves.
- Deactivating someone revokes all their sessions at once; signing in then answers
  `403 account_disabled`.
- Invites, role changes, (de)activation, password set and staff sign-ins are written to
  `identity.audit_log`.
- In the dev app, the `X-Dev-Actor-*` development headers still work for operational staff roles
  (scripts and tests), but never for `borrower` or `admin`. A bearer token always wins over them.
