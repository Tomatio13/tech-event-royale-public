FROM node:22-bookworm-slim AS deps
WORKDIR /app/apps/web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN bash -lc 'for i in 1 2 3; do npm ci && exit 0; echo "npm ci failed, retry ${i}/3" >&2; sleep $((i * 5)); done; exit 1'

FROM node:22-bookworm-slim AS build
WORKDIR /app/apps/web
COPY --from=deps /app/apps/web/node_modules ./node_modules
COPY apps/web ./
RUN node scripts/export-demo-snapshot.mjs
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app/apps/web
ENV NODE_ENV=production
ENV PORT=8080
ENV HOSTNAME=0.0.0.0
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=deps /app/apps/web/node_modules ./node_modules
COPY --from=build /app/apps/web ./
COPY apps/planner/skills-repo /app/skills-repo
EXPOSE 8080
CMD ["npm", "run", "start", "--", "--hostname", "0.0.0.0", "--port", "8080"]
