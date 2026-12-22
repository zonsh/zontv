# syntax=docker/dockerfile:1
# The ZonTV server with the built web app and the nightly jobs, for amd64 and arm64:
#   docker build -t zontv .

# What is built is JavaScript, the same for every machine: built once, on the builder's own.
FROM --platform=$BUILDPLATFORM node:22-alpine3.25 AS build
WORKDIR /src
RUN npm install --global --no-fund --no-audit pnpm@12.15.0
# The packages first, so they are only fetched again when they change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY apps/discover/package.json apps/discover/
COPY apps/mobile/package.json apps/mobile/
COPY apps/previews/package.json apps/previews/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY apps/webos/package.json apps/webos/
RUN pnpm install --frozen-lockfile --filter "web..." --filter "@zontv/server..."
COPY LICENSE ./
COPY packages packages
COPY apps/discover apps/discover
COPY apps/previews apps/previews
COPY apps/server apps/server
COPY apps/web apps/web
# Shown at the foot of Settings: which commit this is (there is no git in here).
ARG ZONTV_COMMIT=docker
RUN ZONTV_COMMIT="$ZONTV_COMMIT" pnpm build

FROM node:22-alpine3.25 AS node

# Node alone, without npm and yarn. The same Alpine as the node image's, whose libraries it needs.
FROM alpine:3.25
# ffmpeg is for the preview clips (ZONTV_PREVIEWS_AT); it is Alpine's own package, under the GPL.
RUN apk add --no-cache libstdc++ ffmpeg \
  && addgroup -g 1000 zontv \
  && adduser -D -H -u 1000 -G zontv zontv \
  && mkdir /data && chown zontv:zontv /data
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=build /src/dist/zontv /app
ENV NODE_ENV=production \
  NODE_NO_WARNINGS=1 \
  HOST=0.0.0.0 \
  PORT=3019 \
  ZONTV_WEB_DIR=/app/web \
  ZONTV_ACCOUNTS_FILE=/data/accounts.db \
  ZONTV_CATALOG_FILE=/data/catalog.db \
  ZONTV_PICTURES_DIR=/data/pictures \
  ZONTV_STATE_FILE=/data/server-state.json \
  ZONTV_DISCOVER_FILE=/data/discover.json \
  ZONTV_PREVIEWS_DIR=/data/previews \
  ZONTV_DISCOVER_AT=04:00
USER zontv
VOLUME /data
EXPOSE 3019
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=2s CMD wget -qO /dev/null "http://127.0.0.1:$PORT/zontv/health"
CMD ["node", "/app/main.mjs"]
