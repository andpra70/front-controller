#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/console"
mkdir -p ../data ../nginx/html/public-files

if ! command -v bun >/dev/null || ! bun -e 'if (!Bun.Terminal) process.exit(1)'; then
    echo "Install Bun 1.3.8 or later to run the local console." >&2
    exit 1
fi

if ! command -v node >/dev/null; then
    echo "Install Node.js to run the Vite development server." >&2
    exit 1
fi

if [[ -z "${CONSOLE_OIDC_ISSUER:-}" && -f ../.env ]]; then
    domain="$(sed -n 's/^DOMAIN=//p' ../.env | head -n 1)"
    domain="${domain%\"}"
    domain="${domain#\"}"
    if [[ -n "$domain" ]]; then
        export CONSOLE_OIDC_ISSUER="https://$domain/oauth-server"
    fi
fi

export CONSOLE_PORT="${CONSOLE_DEV_API_PORT:-8092}"
export CONSOLE_BIND=127.0.0.1
export CONSOLE_BASE_PATH=
bun install --frozen-lockfile
bun --watch server/index.ts &
api_pid=$!
node node_modules/vite/bin/vite.js --host 127.0.0.1 --strictPort &
vite_pid=$!
trap 'kill "$api_pid" "$vite_pid" 2>/dev/null || true' EXIT

wait -n "$api_pid" "$vite_pid"
