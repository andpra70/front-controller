#!/usr/bin/env bash
set -euo pipefail

SSH_TARGET="${SSH_TARGET:-server}"

usage() {
    cat <<EOF
Uso:
  ./update-remote.sh front
  ./update-remote.sh service <service-name>

Aggiorna il front controller sul server via SSH. Con "service" aggiorna
prima il front controller e poi il singolo servizio richiesto.

Variabili:
  SSH_TARGET       Host o alias SSH (default: server)
  REMOTE_PROJECT_DIR  Directory progetto remota (default: rilevata dal container)
EOF
}

if [[ $# -lt 1 || $# -gt 2 ]]; then
    usage >&2
    exit 2
fi

MODE="$1"
SERVICE_NAME="${2:-}"
case "$MODE" in
    front)
        [[ $# -eq 1 ]] || { usage >&2; exit 2; }
        ;;
    service)
        [[ $# -eq 2 ]] || { usage >&2; exit 2; }
        [[ "$SERVICE_NAME" =~ ^[a-zA-Z0-9_-]+$ ]] || {
            echo "Nome servizio non valido: $SERVICE_NAME" >&2
            exit 2
        }
        ;;
    *)
        usage >&2
        exit 2
        ;;
esac

REMOTE_PROJECT_DIR="${REMOTE_PROJECT_DIR:-}"

ssh "$SSH_TARGET" bash -s -- "$MODE" "$SERVICE_NAME" "$REMOTE_PROJECT_DIR" <<'REMOTE_SCRIPT'
set -euo pipefail

MODE="$1"
SERVICE_NAME="$2"
PROJECT_DIR="$3"

if [[ -z "$PROJECT_DIR" ]]; then
    PROJECT_DIR="$(docker inspect \
        --format='{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' \
        front-controller 2>/dev/null || true)"
fi

if [[ -z "$PROJECT_DIR" || ! -d "$PROJECT_DIR" ]]; then
    echo "Directory del progetto non trovata sul server. Impostare REMOTE_PROJECT_DIR." >&2
    exit 1
fi

cd "$PROJECT_DIR"

if ! docker compose config --services >/dev/null; then
    echo "Configurazione Docker Compose non valida in $PROJECT_DIR." >&2
    exit 1
fi

if ! docker compose config --services | grep -Fxq front-controller; then
    echo "Il servizio front-controller non è definito nel compose remoto." >&2
    exit 1
fi

if [[ "$MODE" == service ]] && ! docker compose config --services | grep -Fxq "$SERVICE_NAME"; then
    echo "Servizio non definito nel compose remoto: $SERVICE_NAME" >&2
    exit 1
fi

echo "Aggiorno front-controller sul server ($PROJECT_DIR)..."
docker compose pull front-controller
docker compose up -d --no-deps --force-recreate --pull never front-controller

if [[ "$MODE" == service ]]; then
    echo "Aggiorno il servizio $SERVICE_NAME sul server..."
    docker compose pull "$SERVICE_NAME"
    docker compose up -d --no-deps --force-recreate --pull never "$SERVICE_NAME"
fi

echo "Aggiornamento remoto completato."
REMOTE_SCRIPT
