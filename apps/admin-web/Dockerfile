# syntax=docker/dockerfile:1
# Staff console (apps/admin-web) as a container for Google Cloud Run (ADR 0020).
# Build from the REPOSITORY ROOT: the app depends on npm workspace packages (@lendwise/ui, ...).
#   docker build -f apps/admin-web/Dockerfile -t lendwise-admin .
# Runtime settings: docs/deploy/google-cloud.md, "Admin console (Cloud Run)".

ARG NODE_IMAGE=node:22-slim

# Only the npm manifests, so the dependency layer is rebuilt only when one of them changes.
FROM ${NODE_IMAGE} AS manifests
WORKDIR /src
COPY . .
RUN mkdir /manifests \
 && cp package.json package-lock.json /manifests/ \
 && find apps packages -mindepth 2 -maxdepth 2 -name package.json -exec cp --parents {} /manifests/ \;

FROM ${NODE_IMAGE} AS deps
WORKDIR /repo
COPY --from=manifests /manifests/ ./
RUN npm ci --workspace admin-web --no-audit --no-fund

FROM ${NODE_IMAGE} AS build
WORKDIR /repo
# NEXT_OUTPUT=standalone switches next.config.ts to `output: "standalone"`.
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT=standalone
COPY --from=deps /repo/ ./
COPY packages ./packages
COPY apps/admin-web ./apps/admin-web
RUN npm run build --workspace admin-web

FROM ${NODE_IMAGE} AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=8080
WORKDIR /app
# The standalone server keeps the monorepo layout: apps/admin-web/server.js plus a pruned node_modules.
COPY --from=build --chown=node:node /repo/apps/admin-web/.next/standalone/ ./
COPY --from=build --chown=node:node /repo/apps/admin-web/.next/static ./apps/admin-web/.next/static
COPY --from=build --chown=node:node /repo/apps/admin-web/public ./apps/admin-web/public
USER node
WORKDIR /app/apps/admin-web
EXPOSE 8080
# server.js listens on $PORT (Cloud Run sets it; 8080 when unset) and $HOSTNAME.
CMD ["node", "server.js"]
