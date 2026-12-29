# LendWise — Digital Lending System

Multi-surface digital lending platform for Uganda: a FastAPI modular monolith backend, a Flutter borrower mobile app, a Next.js 16 staff console, and a public marketing website deployed to Google Cloud Run, Cloud SQL (PostgreSQL 16), and Firebase Hosting.

> **Status:** Pre-launch engineering on `feature/app-feedback`. Nothing here is approved for live lending, real applicant decisions, or live payouts until all human-approval checkpoints in [AGENTS.md](AGENTS.md) and [docs/production-checklist.md](docs/production-checklist.md) are signed off.

## Architecture & Repository Layout

```text
AGENTS.md                 Engineering contract (DDD/hexagonal rules, human checkpoints)
CLAUDE.md                 Repository commands and conventions (imports AGENTS.md)
backend/                  FastAPI modular monolith (Python 3.12, uv, PostgreSQL 16, Alembic head 0031)
  src/lending/
    identity/             Email/Google/SMS-code + PIN auth, login lockout, KYC, avatars, staff, audit log
    credit/               Maker-checker level ladder & per-level pricing (ADR 0032), borrowing limits
    origination/          Quotes, applications, GnuGrid CRB checks, decisions, offer accept/decline/expiry
    servicing/            Disbursement-gated loans, double-entry journal, MoMo/card, late fees, collections
    notifications/        Outbox relay, reminders, FCM push, Africa's Talking SMS, SMTP email, broadcasts
    privacy/              DPPA 2019 borrower data-rights requests (access, deletion, correction, withdraw)
    support/              Support ticket chat + Groq/LangGraph AI assistant (Postgres conversation store)
    shared/               Shared kernel (Decimal Money, UTC checks, auth, outbox feed, errors)
    main.py               Sole composition root
  migrations/versions/    Alembic migrations (0001–0031)
  tests/                  unit/, integration/ (incl. @pytest.mark.postgres), architecture/ (AST rules)
app/                      Flutter borrower mobile app (Android/iOS, GoRouter, ML Kit OCR/selfie)
apps/admin-web/           Next.js 16 staff console (BFF /api/* proxy, httpOnly session cookie)
apps/website/             Public marketing & Google Play legal site (vinext static export -> Firebase Hosting)
packages/                 Shared JS/TS workspaces: api-types, design-tokens, ui
infrastructure/           Local PostgreSQL 16 Docker Compose (127.0.0.1:55432)
docs/                     ADRs (0001–0037), api/mvp-contract.md, deploy/google-cloud.md, production-checklist.md, legal/
```

Retired directories (`apps/borrower-web/`, `mobileapp/`) are leftover build artifacts only.

## Quick Start

### Backend (FastAPI + PostgreSQL 16)

On hosts where ROS leaks into `PYTHONPATH`, prefix `uv run` with `env -u PYTHONPATH`:

```bash
docker compose -f infrastructure/docker-compose.dev.yml up -d --wait
cd backend
cp .env.example .env && set -a && . ./.env && set +a
env -u PYTHONPATH uv sync
env -u PYTHONPATH uv run alembic upgrade head
env -u PYTHONPATH uv run uvicorn lending.main:create_dev_app --factory --reload
```

Leave `DATABASE_URL` unset to run against in-memory storage instead. The dev app uses placeholder seed data and must never be deployed. See [backend/README.md](backend/README.md) for `create-staff` and production factory settings, and [docs/deploy/google-cloud.md](docs/deploy/google-cloud.md) for Cloud Run / Cloud SQL / Firebase Hosting deployment.

### Verification Gates

```bash
# Backend
cd backend
env -u PYTHONPATH uv run alembic heads
env -u PYTHONPATH uv run ruff check .
env -u PYTHONPATH uv run ruff format --check .
env -u PYTHONPATH uv run mypy
env -u PYTHONPATH uv run pytest

# Web monorepo (admin-web, website, packages)
cd ..
npm run lint && npm run typecheck && npm run test
LENDWISE_ALLOW_PLACEHOLDERS=1 LENDWISE_ALLOW_LOCALHOST=1 npm run build:static --workspace website

# Flutter borrower app
cd app
flutter analyze && flutter test
```

## Key Docs

- [Production readiness checklist](docs/production-checklist.md) — completed Wave 1 hardening, Wave 2 items, and mandatory human approvals
- [Engineering contract](AGENTS.md) — architecture rules enforced by `backend/tests/architecture/`
- [MVP API contract](docs/api/mvp-contract.md) — endpoint specifications and error codes
- [Google Cloud deployment runbook](docs/deploy/google-cloud.md) — Cloud Run, Cloud SQL, Cloud Scheduler, and Firebase Hosting
- [Open business & legal questions](docs/client-questions.md) — owner/counsel decisions required before launch
