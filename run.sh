#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"
mkdir -p data/mongo data/minio data/redis export-mongo export-minio nginx/html/public-files

STACK_NAME="${STACK_NAME:-front-controller}"

if [[ ! -f .env ]]; then
    echo "Missing .env file. Continuing with DOMAIN=localhost."
fi

DOMAIN="${DOMAIN:-localhost}"
if [[ -f .env ]]; then
    set -a
    . ./.env
    set +a
    DOMAIN="${DOMAIN:-localhost}"
fi

REGISTRY="${REGISTRY:-docker.io/andpra70}"
IMAGE_NAME="${IMAGE_NAME:-front-controller}"
TAG="${TAG:-latest}"
FULL_IMAGE="${REGISTRY}/${IMAGE_NAME}:${TAG}"
CONSOLE_IMAGE="${REGISTRY}/${CONSOLE_IMAGE_NAME:-front-controller-console}:${TAG}"
CONSOLE_PATH="${CONSOLE_BASE_PATH:-}"
export REGISTRY IMAGE_NAME TAG

docker compose -p "$STACK_NAME" pull
if docker compose -p "$STACK_NAME" ps --all -q | grep -q .; then
    docker compose -p "$STACK_NAME" down
fi

docker compose -p "$STACK_NAME" up -d --force-recreate --pull never --remove-orphans

echo "Stack started"
echo "Front controller image: $FULL_IMAGE"
echo "Console image: $CONSOLE_IMAGE"
echo "Local console: http://127.0.0.1:${CONSOLE_HOST_PORT:-8092}${CONSOLE_PATH:+/${CONSOLE_PATH#/}}"
echo "HTTP URL:  http://${DOMAIN}"
echo "Local Mongo:  mongodb://localhost:${MONGO_HOST_PORT:-27017}"
echo "Mongo Express: http://localhost:${MONGO_EXPRESS_HOST_PORT:-8081}"
echo "HTTPS URL: https://${DOMAIN}"
echo "Public NAT required: TCP 80 -> 80, TCP 443 -> 443"
