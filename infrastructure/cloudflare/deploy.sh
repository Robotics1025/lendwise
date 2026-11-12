#!/usr/bin/env bash
# Build and deploy LendWise to Cloudflare Workers: lendwise-api (Worker + backend Container),
# lendwise-portal, lendwise-admin and lendwise-website. Runbook: docs/deploy/cloudflare.md.
#
# Usage (from anywhere in the repository):
#   export CLOUDFLARE_API_TOKEN=...   # never pass it on the command line
#   export CLOUDFLARE_ACCOUNT_ID=...
#   infrastructure/cloudflare/deploy.sh            # all four, in order
#   infrastructure/cloudflare/deploy.sh api        # only some: api, portal, admin, website
#
# Values come from infrastructure/cloudflare/secrets.env (gitignored; copy secrets.example.env).
# The script never prints a secret value: it prints names, URLs and wrangler's own output only.
# Secrets go to Cloudflare in a temporary 0600 file that is deleted on exit.
set -euo pipefail
umask 077

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
SECRETS_FILE="${LENDWISE_SECRETS_FILE:-$HERE/secrets.env}"
export WRANGLER_SEND_METRICS=false
# Prefer IPv4: on hosts with broken IPv6, Node's fetch (wrangler, the vinext font download)
# otherwise times out with UND_ERR_CONNECT_TIMEOUT.
# The longer happy-eyeballs attempt timeout helps the same hosts on slow connections.
export NODE_OPTIONS="${NODE_OPTIONS:-} --dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=2000"

die() { printf 'deploy.sh: %s\n' "$*" >&2; exit 1; }
step() { printf '\n==> %s\n' "$*"; }

# --- Arguments --------------------------------------------------------------------------------
TARGETS=("$@")
[ ${#TARGETS[@]} -eq 0 ] && TARGETS=(api portal admin website)
for t in "${TARGETS[@]}"; do
  case "$t" in api | portal | admin | website) ;; *) die "unknown target '$t' (api, portal, admin, website)" ;; esac
done
wants() { local t; for t in "${TARGETS[@]}"; do [ "$t" = "$1" ] && return 0; done; return 1; }

# --- Credentials and secrets ------------------------------------------------------------------
[ -n "${CLOUDFLARE_API_TOKEN:-}" ] || die "CLOUDFLARE_API_TOKEN is not set"
[ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] || die "CLOUDFLARE_ACCOUNT_ID is not set"
[ -f "$SECRETS_FILE" ] || die "missing $SECRETS_FILE (copy secrets.example.env and fill it in)"

# Read NAME=value lines without executing anything; values are exported, never printed.
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%$'\r'}"
  case "$line" in '' | '#'*) continue ;; esac
  name="${line%%=*}"
  value="${line#*=}"
  [[ "$name" =~ ^[A-Z][A-Z0-9_]*$ ]] || die "bad line in secrets file (expected NAME=value): name '$name'"
  export "$name=$value"
done <"$SECRETS_FILE"

missing=()
require() { local n; for n in "$@"; do [ -n "${!n:-}" ] || missing+=("$n"); done; }
wants api && require DATABASE_URL KYC_ENCRYPTION_KEY SMTP_USER SMTP_PASSWORD
wants portal && require NEXT_PUBLIC_FIREBASE_API_KEY NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN \
  NEXT_PUBLIC_FIREBASE_PROJECT_ID NEXT_PUBLIC_FIREBASE_APP_ID
[ ${#missing[@]} -eq 0 ] || die "empty in secrets file: ${missing[*]}"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# --- Public URLs ------------------------------------------------------------------------------
# Default: https://<worker>.<account's workers.dev subdomain>.workers.dev
cf_api() {
  # The token goes to curl in a header file on a pipe, not on the command line.
  curl -fsS "https://api.cloudflare.com/client/v4$1" \
    -H @<(printf 'Authorization: Bearer %s\n' "$CLOUDFLARE_API_TOKEN")
}
if [ -z "${API_URL:-}" ] || [ -z "${WEBSITE_URL:-}" ] || [ -z "${PORTAL_URL:-}" ] || [ -z "${ADMIN_URL:-}" ]; then
  SUBDOMAIN="$(cf_api "/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/subdomain" |
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s);process.stdout.write((r.result&&r.result.subdomain)||"")})')" ||
    die "could not read the account's workers.dev subdomain (check the token's Workers permissions)"
  [ -n "$SUBDOMAIN" ] || die "this account has no workers.dev subdomain yet: open Workers & Pages in the dashboard once to choose one"
fi
API_URL="${API_URL:-https://lendwise-api.$SUBDOMAIN.workers.dev}"
WEBSITE_URL="${WEBSITE_URL:-https://lendwise-website.$SUBDOMAIN.workers.dev}"
PORTAL_URL="${PORTAL_URL:-https://lendwise-portal.$SUBDOMAIN.workers.dev}"
ADMIN_URL="${ADMIN_URL:-https://lendwise-admin.$SUBDOMAIN.workers.dev}"

# --- lendwise-api -----------------------------------------------------------------------------
deploy_api() {
  step "lendwise-api (Worker + backend Container; builds backend/Dockerfile with Docker)"
  command -v docker >/dev/null || die "docker is required to build the backend image"
  local dir="$ROOT/infrastructure/cloudflare/api"
  npm ci --prefix "$dir" --no-audit --no-fund >/dev/null
  # Secrets as JSON (no shell or dotenv expansion), written by node from the environment.
  LW_SECRET_NAMES="DATABASE_URL KYC_ENCRYPTION_KEY SMTP_USER SMTP_PASSWORD SMTP_FROM FIREBASE_PROJECT_ID KYC_REQUIRE_SELFIE INTEREST_CAP_MONTHLY JOBS_SECRET FCM_SERVICE_ACCOUNT_JSON NOTIFY_PUSH NOTIFY_SMS NOTIFY_EMAIL" \
    node -e '
      const out = {};
      for (const n of process.env.LW_SECRET_NAMES.split(" ")) if (process.env[n]) out[n] = process.env[n];
      require("fs").writeFileSync(process.argv[1], JSON.stringify(out), { mode: 0o600 });
      console.log("secrets: " + Object.keys(out).join(", "));
    ' "$TMP/api-secrets.json"
  (cd "$dir" && npx wrangler deploy --secrets-file "$TMP/api-secrets.json" \
    --var "BORROWER_PORTAL_URL:$PORTAL_URL" --var "ADMIN_PORTAL_URL:$ADMIN_URL")
  rm -f "$TMP/api-secrets.json"
}

# --- Next.js apps (vinext) --------------------------------------------------------------------
INSTALLED=0
install_apps() {
  [ "$INSTALLED" = 1 ] && return
  step "npm ci (apps)"
  (cd "$ROOT" && npm ci --no-audit --no-fund >/dev/null)
  INSTALLED=1
}

# deploy_app <workspace> <worker name> [--var NAME:value ...]
deploy_app() {
  local workspace="$1" name="$2"
  shift 2
  install_apps
  step "$name (apps/$workspace)"
  # Google Fonts are downloaded and self-hosted at build time; cf:build fails if that download
  # did not complete (flaky network), so retry a few times. Downloaded files stay cached in
  # apps/<app>/.vinext/fonts between tries.
  local n
  for n in 1 2 3 4 5; do
    if (cd "$ROOT" && npm run cf:build --workspace "$workspace"); then break; fi
    [ "$n" = 5 ] && die "build of $workspace failed"
    echo "build failed, retrying ($n/5)"
  done
  # The admin is real Next.js built by OpenNext into .open-next (ADR 0019); its wrangler.jsonc
  # points at that output. The other apps still build with vinext into dist/server.
  if [ -f "$ROOT/apps/$workspace/open-next.config.ts" ]; then
    (cd "$ROOT/apps/$workspace" && npx wrangler deploy "$@")
  else
    (cd "$ROOT/apps/$workspace" && npx wrangler deploy --config dist/server/wrangler.json "$@")
  fi
}

wants api && deploy_api
wants portal && deploy_app borrower-web lendwise-portal \
  --var "BACKEND_URL:$API_URL" --var "WEBSITE_URL:$WEBSITE_URL"
wants admin && deploy_app admin-web lendwise-admin --var "BACKEND_URL:$API_URL"
wants website && deploy_app website lendwise-website \
  --var "BACKEND_URL:$API_URL" --var "BORROWER_PORTAL_URL:$PORTAL_URL"

# --- Summary ----------------------------------------------------------------------------------
step "URLs"
wants api && printf '  lendwise-api      %s   (check %s/healthz and %s/readyz)\n' "$API_URL" "$API_URL" "$API_URL"
wants portal && printf '  lendwise-portal   %s\n' "$PORTAL_URL"
wants admin && printf '  lendwise-admin    %s\n' "$ADMIN_URL"
wants website && printf '  lendwise-website  %s\n' "$WEBSITE_URL"
if wants api; then
  step "waking the backend (first start builds nothing, but runs migrations; allow a minute or two)"
  if curl -fsS -m 180 "$API_URL/readyz"; then echo; else echo "  /readyz did not answer 200 yet; retry in a minute (see the runbook)"; fi
fi
