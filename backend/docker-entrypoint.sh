#!/bin/sh
# serve (default): the production API on $PORT. Any other argument is a lending.main command,
# for example `migrate`, `expire-offers` or `create-staff --email ... --name ... --roles admin`.
set -eu
if [ "${1:-serve}" = "serve" ]; then
  exec uvicorn lending.main:create_production_app --factory \
    --host 0.0.0.0 --port "${PORT:-8000}" \
    --proxy-headers --forwarded-allow-ips "${FORWARDED_ALLOW_IPS:-*}" \
    --no-server-header
fi
exec python -m lending.main "$@"
