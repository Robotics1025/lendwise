#!/bin/sh
# serve (default): the production API on $PORT. Any other argument is a lending.main command,
# for example `migrate`, `seed-placeholder-products`, `expire-offers` or
# `create-staff --email ... --name ... --roles admin`.
#
# MIGRATE_ON_START=1 runs `migrate` as its own process before the server starts, and refuses to
# start the server if it fails. Use it only where the host has no pre-deploy step (Render free
# plan); otherwise run `migrate` as a separate deploy step.
set -eu
if [ "${1:-serve}" = "serve" ]; then
  if [ "${MIGRATE_ON_START:-0}" = "1" ]; then
    python -m lending.main migrate
  fi
  exec uvicorn lending.main:create_production_app --factory \
    --host 0.0.0.0 --port "${PORT:-8000}" \
    --proxy-headers --forwarded-allow-ips "${FORWARDED_ALLOW_IPS:-*}" \
    --no-server-header
fi
exec python -m lending.main "$@"
