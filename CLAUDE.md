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

Run the dev API (in-memory storage, dev header auth, test-only product data):

```bash
cd backend
LENDING_ENV=development uv run uvicorn lending.main:create_dev_app --factory --reload
```

## Conventions

- Architecture decisions live in `docs/adr/`. Add an ADR before changing a rule in AGENTS.md.
- Work items live in `docs/work-items/` using the orchestration contract (see ORIG-001).
- Read-only review agents live in `.claude/agents/`. Give each agent the smallest tool set its role needs.
- Product terms in tests and the dev app are fixtures, not approved lending policy.
