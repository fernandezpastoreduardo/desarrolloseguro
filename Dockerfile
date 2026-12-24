FROM node:26.13.1-alpine3.24 AS node-base

RUN apk upgrade --no-cache

WORKDIR /workspace

FROM node-base AS pnpm-base

RUN npm install --global pnpm@12.10.0

FROM node-base AS node-runtime-base

RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

FROM pnpm-base AS development

# Match CI's system-level test prerequisites inside the local Linux lab image.
RUN apk add --no-cache bash openssl openjdk21-jre-headless

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/desarrollo-seguro/api/package.json apps/desarrollo-seguro/api/package.json
COPY apps/desarrollo-seguro/core/package.json apps/desarrollo-seguro/core/package.json
COPY apps/desarrollo-seguro/persistence/package.json apps/desarrollo-seguro/persistence/package.json
COPY apps/desarrollo-seguro/web/package.json apps/desarrollo-seguro/web/package.json
COPY apps/desarrollo-seguro/worker/package.json apps/desarrollo-seguro/worker/package.json
RUN --mount=type=cache,target=/pnpm-store,sharing=locked pnpm install --store-dir /pnpm-store --frozen-lockfile

COPY . .
RUN chown -R node:node /workspace

USER node

EXPOSE 3001 5173

FROM development AS development-security-build

RUN pnpm --filter @desarrolloseguro/api build \
  && pnpm --filter @desarrolloseguro/web build

FROM mcr.microsoft.com/playwright:v1.65.0-noble AS development-security-lighthouse

WORKDIR /workspace

COPY --from=development-security-build --chown=pwuser:pwuser /workspace /workspace
COPY --from=pnpm-base /usr/local/lib/node_modules/pnpm /usr/local/lib/node_modules/pnpm
COPY --from=pnpm-base /usr/local/bin/pnpm /usr/local/bin/pnpm

ENV CI=true \
    LIGHTHOUSE_USE_PREBUILT_DIST=true

USER pwuser

CMD ["pnpm", "test:lighthouse"]

FROM development AS development-security-executor-build

RUN pnpm --filter @desarrolloseguro/worker build

FROM development AS development-security-worker-build

RUN pnpm --filter @desarrolloseguro/worker build

FROM pnpm-base AS development-security-production-dependencies

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/desarrollo-seguro/api/package.json apps/desarrollo-seguro/api/package.json
COPY apps/desarrollo-seguro/core/package.json apps/desarrollo-seguro/core/package.json
COPY apps/desarrollo-seguro/persistence/package.json apps/desarrollo-seguro/persistence/package.json
COPY apps/desarrollo-seguro/web/package.json apps/desarrollo-seguro/web/package.json
COPY apps/desarrollo-seguro/worker/package.json apps/desarrollo-seguro/worker/package.json
RUN --mount=type=cache,target=/pnpm-store,sharing=locked pnpm install --store-dir /pnpm-store --prod --filter @desarrolloseguro/api... --frozen-lockfile --ignore-scripts

FROM node-runtime-base AS development-security-production

ENV NODE_ENV=production \
    DS_API_PORT=3001 \
    DS_API_TLS_REQUIRED=true \
    DS_DATABASE_URL_FILE_REQUIRED=true \
    DS_DATABASE_TLS_REQUIRED=true

COPY --from=development-security-production-dependencies --chown=node:node /workspace/node_modules /workspace/node_modules
COPY --from=development-security-production-dependencies --chown=node:node /workspace/apps/desarrollo-seguro/api/node_modules /workspace/apps/desarrollo-seguro/api/node_modules
COPY --from=development-security-production-dependencies --chown=node:node /workspace/apps/desarrollo-seguro/persistence/node_modules /workspace/apps/desarrollo-seguro/persistence/node_modules
COPY --from=development-security-production-dependencies /workspace/apps/desarrollo-seguro/api/package.json /workspace/apps/desarrollo-seguro/api/package.json
COPY --from=development-security-production-dependencies /workspace/apps/desarrollo-seguro/core/package.json /workspace/apps/desarrollo-seguro/core/package.json
COPY --from=development-security-production-dependencies /workspace/apps/desarrollo-seguro/persistence/package.json /workspace/apps/desarrollo-seguro/persistence/package.json
COPY --from=development-security-build --chown=node:node /workspace/apps/desarrollo-seguro/api/dist /workspace/apps/desarrollo-seguro/api/dist
COPY --from=development-security-build --chown=node:node /workspace/apps/desarrollo-seguro/core/dist /workspace/apps/desarrollo-seguro/core/dist
COPY --from=development-security-build --chown=node:node /workspace/apps/desarrollo-seguro/persistence/dist /workspace/apps/desarrollo-seguro/persistence/dist
COPY --chown=node:node apps/desarrollo-seguro/persistence/migrations /workspace/apps/desarrollo-seguro/persistence/migrations
# M4 del volcado de logs (persistent-logs-dump.md §3.2): se ejecuta con node en un contenedor one-shot sin red.
COPY --chown=node:node scripts/log-dump/allowlist.mjs scripts/log-dump/partition.mjs scripts/log-dump/redact-line.mjs scripts/log-dump/redact-cli.mjs /workspace/scripts/log-dump/

USER node

EXPOSE 3001

CMD ["node", "apps/desarrollo-seguro/api/dist/main.js"]

FROM pnpm-base AS development-security-executor-dependencies

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/desarrollo-seguro/api/package.json apps/desarrollo-seguro/api/package.json
COPY apps/desarrollo-seguro/core/package.json apps/desarrollo-seguro/core/package.json
COPY apps/desarrollo-seguro/persistence/package.json apps/desarrollo-seguro/persistence/package.json
COPY apps/desarrollo-seguro/web/package.json apps/desarrollo-seguro/web/package.json
COPY apps/desarrollo-seguro/worker/package.json apps/desarrollo-seguro/worker/package.json
RUN --mount=type=cache,target=/pnpm-store,sharing=locked pnpm install --store-dir /pnpm-store --prod --filter @desarrolloseguro/worker... --frozen-lockfile --ignore-scripts

FROM node-runtime-base AS development-security-executor

ENV NODE_ENV=production

COPY --from=development-security-executor-dependencies --chown=node:node /workspace/node_modules /workspace/node_modules
COPY --from=development-security-executor-dependencies --chown=node:node /workspace/apps/desarrollo-seguro/worker/node_modules /workspace/apps/desarrollo-seguro/worker/node_modules
COPY --from=development-security-executor-build --chown=node:node /workspace/apps/desarrollo-seguro/worker/dist /workspace/apps/desarrollo-seguro/worker/dist
COPY --from=development-security-executor-build --chown=node:node /workspace/apps/desarrollo-seguro/worker/package.json /workspace/apps/desarrollo-seguro/worker/package.json
COPY --from=development-security-executor-build --chown=node:node /workspace/apps/desarrollo-seguro/core/dist /workspace/apps/desarrollo-seguro/core/dist
COPY --from=development-security-executor-build --chown=node:node /workspace/apps/desarrollo-seguro/core/package.json /workspace/apps/desarrollo-seguro/core/package.json
COPY --chown=node:node scripts/executor-sandbox-probe.mjs /workspace/scripts/executor-sandbox-probe.mjs

USER node

ENTRYPOINT ["node", "apps/desarrollo-seguro/worker/dist/transport-v1-executor-child.js"]

FROM development-security-executor AS development-security-egress-broker

ENTRYPOINT ["node", "apps/desarrollo-seguro/worker/dist/transport-v1-egress-broker-child.js"]

FROM development-security-executor AS development-security-privacy-egress

ENTRYPOINT ["node", "apps/desarrollo-seguro/worker/dist/privacy-egress-proxy-entrypoint.js"]

FROM mcr.microsoft.com/playwright:v1.66.1-noble AS development-security-privacy-browser

ENV NODE_ENV=production \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    DS_PRIVACY_PROXY_URL=http://privacy-egress:3128

WORKDIR /workspace

RUN npm install --global pnpm@12.10.0 \
    && apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade --yes --no-install-recommends \
    && rm -rf /usr/lib/node_modules/npm /usr/local/lib/node_modules/npm \
    && rm -f /usr/bin/npm /usr/bin/npx /usr/local/bin/npm /usr/local/bin/npx \
    && apt-get purge --yes gstreamer1.0-plugins-bad libgstreamer-plugins-bad1.0-0 \
    && apt-get autoremove --yes \
    && rm -rf /var/lib/apt/lists/*

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/desarrollo-seguro/api/package.json apps/desarrollo-seguro/api/package.json
COPY apps/desarrollo-seguro/core/package.json apps/desarrollo-seguro/core/package.json
COPY apps/desarrollo-seguro/persistence/package.json apps/desarrollo-seguro/persistence/package.json
COPY apps/desarrollo-seguro/web/package.json apps/desarrollo-seguro/web/package.json
COPY apps/desarrollo-seguro/worker/package.json apps/desarrollo-seguro/worker/package.json
RUN --mount=type=cache,target=/pnpm-store,sharing=locked pnpm install --store-dir /pnpm-store --prod --filter @desarrolloseguro/worker... --frozen-lockfile --ignore-scripts

RUN rm -rf /usr/lib/node_modules/pnpm /usr/local/lib/node_modules/pnpm \
    && rm -f /usr/bin/pnpm /usr/bin/pnpx /usr/local/bin/pnpm /usr/local/bin/pnpx

COPY --from=development-security-worker-build --chown=pwuser:pwuser /workspace/apps/desarrollo-seguro/worker/dist /workspace/apps/desarrollo-seguro/worker/dist
COPY --from=development-security-worker-build --chown=pwuser:pwuser /workspace/apps/desarrollo-seguro/core/dist /workspace/apps/desarrollo-seguro/core/dist
COPY --chown=pwuser:pwuser apps/desarrollo-seguro/worker/scripts/privacy-browser-fixture-smoke.mjs /workspace/apps/desarrollo-seguro/worker/scripts/privacy-browser-fixture-smoke.mjs
COPY --chown=pwuser:pwuser apps/desarrollo-seguro/worker/test/fixtures/https-fixture.cjs /workspace/apps/desarrollo-seguro/worker/test/fixtures/https-fixture.cjs

USER pwuser

ENTRYPOINT ["node", "apps/desarrollo-seguro/worker/dist/privacy-browser-executor-entrypoint.js"]

FROM pnpm-base AS development-security-worker-dependencies

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/desarrollo-seguro/api/package.json apps/desarrollo-seguro/api/package.json
COPY apps/desarrollo-seguro/core/package.json apps/desarrollo-seguro/core/package.json
COPY apps/desarrollo-seguro/persistence/package.json apps/desarrollo-seguro/persistence/package.json
COPY apps/desarrollo-seguro/web/package.json apps/desarrollo-seguro/web/package.json
COPY apps/desarrollo-seguro/worker/package.json apps/desarrollo-seguro/worker/package.json
RUN --mount=type=cache,target=/pnpm-store,sharing=locked pnpm install --store-dir /pnpm-store --prod --filter @desarrolloseguro/worker... --frozen-lockfile --ignore-scripts

FROM node-runtime-base AS development-security-worker

ARG DS_RELEASE_REVISION=
ENV DS_RELEASE_REVISION=${DS_RELEASE_REVISION}
ENV NODE_ENV=production

COPY --from=development-security-worker-dependencies --chown=node:node /workspace/node_modules /workspace/node_modules
COPY --from=development-security-worker-dependencies --chown=node:node /workspace/apps/desarrollo-seguro/worker/node_modules /workspace/apps/desarrollo-seguro/worker/node_modules
COPY --from=development-security-worker-dependencies --chown=node:node /workspace/apps/desarrollo-seguro/persistence/node_modules /workspace/apps/desarrollo-seguro/persistence/node_modules
COPY --from=development-security-worker-build --chown=node:node /workspace/apps/desarrollo-seguro/worker/dist /workspace/apps/desarrollo-seguro/worker/dist
COPY --from=development-security-worker-build --chown=node:node /workspace/apps/desarrollo-seguro/worker/package.json /workspace/apps/desarrollo-seguro/worker/package.json
COPY --from=development-security-worker-build --chown=node:node /workspace/apps/desarrollo-seguro/core/dist /workspace/apps/desarrollo-seguro/core/dist
COPY --from=development-security-worker-build --chown=node:node /workspace/apps/desarrollo-seguro/core/package.json /workspace/apps/desarrollo-seguro/core/package.json
COPY --from=development-security-worker-build --chown=node:node /workspace/apps/desarrollo-seguro/persistence/dist /workspace/apps/desarrollo-seguro/persistence/dist
COPY --from=development-security-worker-build --chown=node:node /workspace/apps/desarrollo-seguro/persistence/package.json /workspace/apps/desarrollo-seguro/persistence/package.json

USER node

ENTRYPOINT ["node", "apps/desarrollo-seguro/worker/dist/worker-entrypoint.js"]

FROM development-security-worker AS development-security-runtime-coordinator

USER root:root

RUN apk add --no-cache docker-cli

ENTRYPOINT ["node", "apps/desarrollo-seguro/worker/dist/runtime-coordinator-entrypoint.js"]

FROM nginx:1.30-alpine AS development-security-web

RUN apk upgrade --no-cache

COPY docker/nginx-development-security.conf /etc/nginx/conf.d/default.conf
COPY --from=development-security-build /workspace/apps/desarrollo-seguro/web/dist/nginx-security-headers.conf /etc/nginx/snippets/development-security-csp.conf
COPY --from=development-security-build /workspace/apps/desarrollo-seguro/web/dist /usr/share/nginx/html/app
COPY --from=development-security-build /workspace/apps/desarrollo-seguro/web/dist/desarrollo-seguro /usr/share/nginx/html/desarrollo-seguro

USER 101:101

EXPOSE 8080
