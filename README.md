# Digital Lending System

Borrower and admin web apps plus a FastAPI backend for loan origination, offers, disbursement,
servicing, repayments, accounting and reconciliation.

**Status:** early development. Only the Loan Origination slice exists. Nothing here is certified
or approved for live lending, and no live payment provider is connected.

## Layout

```
AGENTS.md            engineering contract for humans and AI agents
CLAUDE.md            Claude Code project instructions (imports AGENTS.md)
.claude/agents/      read-only review agents
backend/             FastAPI modular monolith (Python 3.12, uv)
  src/lending/<context>/{domain,application,infrastructure,presentation}
  tests/{unit,integration,architecture}
docs/adr/            architecture decision records
docs/work-items/     work items in the orchestration contract format
apps/                Next.js borrower and admin apps (not started)
```

## Backend quick start

```bash
cd backend
uv sync
uv run pytest            # PostgreSQL tests need Docker; they skip without it
docker compose -f ../infrastructure/docker-compose.dev.yml up -d --wait
cp .env.example .env && set -a && . ./.env && set +a
uv run alembic upgrade head
uv run uvicorn lending.main:create_dev_app --factory --reload
```

The dev app stores data in PostgreSQL when `DATABASE_URL` is set (in memory otherwise) and uses
header-based dev authentication
(`X-Dev-Actor-Id`, `X-Dev-Actor-Roles`). Never deploy it.

## Implemented so far

| Work item | Scope | State |
|---|---|---|
| [ORIG-001](docs/work-items/ORIG-001.yaml) | Loan application submit, approve/reject, read; PostgreSQL storage | Implemented, Codex-reviewed |
| [PROD-001](docs/work-items/PROD-001.yaml) | Versioned loan products, maker-checker publishing | Implemented, awaiting review |

## Next

1. Independent review of ORIG-001 and green CI.
2. Outbox relay that publishes stored events.
3. Connect origination to loan products' published terms; PostgreSQL adapter for loan products.
4. Borrower and admin Next.js apps.
