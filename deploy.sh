#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"
mkdir -p data/mongo data/minio data/redis export-mongo export-minio nginx/html/public-files

REGISTRY="${REGISTRY:-docker.io/andpra70}"
IMAGE_NAME="${IMAGE_NAME:-front-controller}"
TAG="${TAG:-latest}"
FULL_IMAGE="${REGISTRY}/${IMAGE_NAME}:${TAG}"
CONSOLE_IMAGE="${REGISTRY}/${CONSOLE_IMAGE_NAME:-front-controller-console}:${TAG}"
OAUTH_IMAGE="${REGISTRY}/${OAUTH_IMAGE_NAME:-oauth-server}:${OAUTH_TAG:-latest}"
OAUTH_CONTEXT="${OAUTH_SERVER_BUILD_CONTEXT:-../app/oauth-server}"

if [[ ! -f .env ]]; then
    echo "Missing .env file. Continuing with DOMAIN=localhost."
fi

docker build --target gateway -t "$FULL_IMAGE" .
docker build --pull --target console -t "$CONSOLE_IMAGE" .
docker build -t "$OAUTH_IMAGE" "$OAUTH_CONTEXT"
docker push "$FULL_IMAGE"
docker push "$CONSOLE_IMAGE"
docker push "$OAUTH_IMAGE"

echo "Images published: $FULL_IMAGE, $CONSOLE_IMAGE, $OAUTH_IMAGE"
