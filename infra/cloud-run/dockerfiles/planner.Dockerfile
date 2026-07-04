FROM node:22-bookworm-slim AS deps
WORKDIR /app/apps/planner
COPY apps/planner/package.json apps/planner/package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app/apps/planner
COPY --from=deps /app/apps/planner/node_modules ./node_modules
COPY apps/planner ./
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app/apps/planner
ENV NODE_ENV=production
ENV PORT=8080
ENV HOSTNAME=0.0.0.0
ENV SKILLS_ROOT=/app/skills-repo
COPY --from=deps /app/apps/planner/node_modules ./node_modules
COPY --from=build /app/apps/planner/.mastra/output ./.mastra/output
COPY apps/planner/skills-repo /app/skills-repo
EXPOSE 8080
WORKDIR /app/apps/planner/.mastra/output
CMD ["node", "index.mjs"]
