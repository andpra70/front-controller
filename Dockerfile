FROM oven/bun:1.3.8 AS console-build
WORKDIR /app
COPY console/package.json console/bun.lock ./
RUN bun install --frozen-lockfile
COPY console/ ./
RUN bun run --bun build && bun install --production --frozen-lockfile

FROM node:24-bookworm-slim AS console-node

FROM ubuntu:24.04 AS console
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
        bash build-essential ca-certificates curl file git iproute2 iputils-ping jq less \
        nano openssh-client procps python3 python3-pip python3-venv rsync \
        tar unzip xz-utils zip \
    && rm -rf /var/lib/apt/lists/*
COPY --from=console-build /usr/local/bin/bun /usr/local/bin/bun
COPY --from=console-node /usr/local/bin/node /usr/local/bin/node
COPY --from=console-node /usr/local/lib/node_modules/ /usr/local/lib/node_modules/
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx
WORKDIR /app
COPY --from=console-build /app/dist ./dist
COPY --from=console-build /app/node_modules ./node_modules
COPY console/server ./server
COPY console/model.ts ./model.ts
ENV CONSOLE_BIND=0.0.0.0 CONSOLE_PORT=8092 CONSOLE_DATA_DIR=/data CONSOLE_PUBLIC_DIR=/public-files HOME=/tmp
USER 65534:1000
EXPOSE 8092
CMD ["bun", "server/index.ts"]

FROM nginxinc/nginx-unprivileged:1.27-alpine AS gateway

USER root
RUN apk add --no-cache logrotate openssl \
    && rm -f /var/log/nginx/access.log /var/log/nginx/error.log \
    && touch /var/log/nginx/front-controller-access.log /var/log/nginx/error.log \
    && mkdir -p /var/www/certbot \
    && chown -R nginx:nginx /var/log/nginx /etc/nginx/conf.d /var/www/certbot

COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/html/ /usr/share/nginx/html/
COPY docker/front-controller/entrypoint.sh /usr/local/bin/front-controller-entrypoint.sh
COPY docker/front-controller/logrotate.conf /etc/logrotate.d/front-controller

RUN chmod 0755 /usr/local/bin/front-controller-entrypoint.sh

USER nginx

EXPOSE 8080
EXPOSE 8443

ENTRYPOINT ["/usr/local/bin/front-controller-entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
