FROM node:22-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV MCP_HTTP_MODE=true
ENV MCP_HTTP_PORT=3000

RUN npm install -g @kajidog/connpass-mcp-server@0.4.1

EXPOSE 3000

CMD ["connpass-mcp-server", "http"]
