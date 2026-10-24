@AGENTS.md

## Working in this repository

Backend lives in `backend/` and is managed with `uv` (Python 3.12).

```bash
cd backend
uv sync                      # install runtime + dev dependencies
uv run pytest                # all tests (unit, integration, architecture)
uv run ruff check .          # lint
uv run ruff format --check . # formatting
uv run mypy                  # strict type check of src/
```

Run the dev API with PostgreSQL (dev header auth, test-only product data):

```bash
docker compose -f infrastructure/docker-compose.dev.yml up -d --wait
cd backend
export LENDING_ENV=development
export DATABASE_URL=postgresql+psycopg://lending:lending-dev@127.0.0.1:55432/lending
uv run alembic upgrade head
uv run uvicorn lending.main:create_dev_app --factory --reload
```

Leave `DATABASE_URL` unset to run on in-memory storage instead.
On this machine, prefix `uv run` with `env -u PYTHONPATH` (ROS leaks pytest plugins).

## Conventions

- Architecture decisions live in `docs/adr/`. Add an ADR before changing a rule in AGENTS.md.
- Work items live in `docs/work-items/` using the orchestration contract (see ORIG-001).
- Read-only review agents live in `.claude/agents/`. Give each agent the smallest tool set its role needs.
- Product terms in tests and the dev app are fixtures, not approved lending policy.
