FROM node:22-bookworm-slim AS deps
WORKDIR /app/apps/connect
COPY apps/connect/package.json apps/connect/package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app/apps/connect
COPY --from=deps /app/apps/connect/node_modules ./node_modules
COPY apps/connect ./
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app/apps/connect
ENV NODE_ENV=production
ENV PORT=8080
ENV HOSTNAME=0.0.0.0
ENV SKILLS_ROOT=/app/skills-repo
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=deps /app/apps/connect/node_modules ./node_modules
COPY --from=build /app/apps/connect/.mastra/output ./.mastra/output
COPY apps/planner/skills-repo /app/skills-repo
EXPOSE 8080
WORKDIR /app/apps/connect/.mastra/output
CMD ["node", "index.mjs"]
