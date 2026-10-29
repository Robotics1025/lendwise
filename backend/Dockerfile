# LendWise backend (FastAPI) for Cloudflare Containers or Render. Build from backend/:
#   docker build -t lendwise-backend .
# Runs `lending.main:create_production_app` on $PORT (default 8000) as a non-root user.
# Migrations are a separate step: docker run --rm -e DATABASE_URL=... lendwise-backend migrate
# (MIGRATE_ON_START=1 runs them just before the server instead, for hosts without a
# pre-deploy step such as Render's free plan.)
# See docs/deploy/cloudflare.md for every environment variable.

ARG PYTHON_IMAGE=python:3.12-slim-bookworm

FROM ghcr.io/astral-sh/uv:0.11.13 AS uv

FROM ${PYTHON_IMAGE} AS build
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PYTHON=/usr/local/bin/python3.12 \
    UV_PROJECT_ENVIRONMENT=/app/.venv
WORKDIR /app
# Dependencies first, so source edits do not reinstall them.
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project --no-cache
COPY src ./src
# Editable install: lending.main finds config/, migrations/ and alembic.ini next to src/.
RUN uv sync --locked --no-dev --no-cache

FROM ${PYTHON_IMAGE} AS runtime
RUN groupadd --system --gid 10001 lending \
    && useradd --system --uid 10001 --gid lending --home-dir /app --no-create-home \
       --shell /usr/sbin/nologin lending
WORKDIR /app
COPY --from=build /app/.venv ./.venv
COPY src ./src
COPY config ./config
COPY migrations ./migrations
COPY alembic.ini ./
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
ENV PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=8000
# Code and config stay root-owned and read-only for the app user.
USER lending:lending
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import os, urllib.request; urllib.request.urlopen(f\"http://127.0.0.1:{os.environ.get('PORT', '8000')}/healthz\", timeout=4)"]
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["serve"]
