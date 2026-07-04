FROM node:22-bookworm-slim AS deps
WORKDIR /app/apps/web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN bash -lc 'for i in 1 2 3; do npm ci && exit 0; echo "npm ci failed, retry ${i}/3" >&2; sleep $((i * 5)); done; exit 1'

FROM node:22-bookworm-slim
WORKDIR /app/apps/web
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
COPY --from=deps /app/apps/web/node_modules ./node_modules
COPY apps/web/scripts/sync-connpass-to-es.mjs ./scripts/sync-connpass-to-es.mjs
CMD ["node", "/app/apps/web/scripts/sync-connpass-to-es.mjs"]
