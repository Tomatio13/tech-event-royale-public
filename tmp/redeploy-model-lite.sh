#!/usr/bin/env bash
set -euo pipefail

cd /home/masato/Workspace/tech-event-royale

PROJECT_ID=tech-event-royale-dev
REGION=asia-northeast1
SHORT_SHA="manual-$(date +%Y%m%d-%H%M%S)"
ES_MCP_URL="http://35.243.104.195:8080/mcp"
CONNPASS_MCP_URL="https://ter-connpass-mcp-47206154852.asia-northeast1.run.app/mcp"
INSIGHT_URL="https://ter-insight-47206154852.asia-northeast1.run.app"
CONNECT_URL="https://ter-connect-47206154852.asia-northeast1.run.app"
PLANNER_URL="https://ter-planner-4ju76pbawa-an.a.run.app"
WEB_INSIGHT_URL="https://ter-insight-4ju76pbawa-an.a.run.app"
WEB_CONNECT_URL="https://ter-connect-4ju76pbawa-an.a.run.app"
ES_AGENT_CARD_URL="${INSIGHT_URL}/api/.well-known/es-agent/agent-card.json"
CONNECT_AGENT_CARD_URL="${CONNECT_URL}/api/.well-known/connect-agent/agent-card.json"

submit() {
	local name="$1"
	shift
	echo "=== ${name} ==="
	gcloud builds submit . \
		--project="${PROJECT_ID}" \
		--region="${REGION}" \
		--config=infra/cloud-run/cloudbuild.yaml \
		--substitutions="^#^$*"
}

submit "1/4 ter-insight" \
	"_DOCKERFILE=infra/cloud-run/dockerfiles/insight.Dockerfile#_IMAGE_NAME=ter-insight#_RESOURCE_KIND=service#_RESOURCE_NAME=ter-insight#_SERVICE_ACCOUNT=runtime-insight@${PROJECT_ID}.iam.gserviceaccount.com#_INGRESS=all#_ALLOW_UNAUTH=#_NO_ALLOW_UNAUTH=1#SHORT_SHA=${SHORT_SHA}#_SET_ENV_VARS=ES_MCP_URL=${ES_MCP_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true#_SET_SECRETS=ES_URL=ter-es-url-dev:latest,GOOGLE_API_KEY=ter-google-api-key-dev:latest,LANGFUSE_PUBLIC_KEY=ter-langfuse-public-dev:latest,LANGFUSE_SECRET_KEY=ter-langfuse-secret-dev:latest,LANGFUSE_BASEURL=ter-langfuse-baseurl-dev:latest#_ENV=dev#_TEAM_LABEL=tech-event-royale"

submit "2/4 ter-connect" \
	"_DOCKERFILE=infra/cloud-run/dockerfiles/connect.Dockerfile#_IMAGE_NAME=ter-connect#_RESOURCE_KIND=service#_RESOURCE_NAME=ter-connect#_SERVICE_ACCOUNT=runtime-connect@${PROJECT_ID}.iam.gserviceaccount.com#_INGRESS=all#_ALLOW_UNAUTH=#_NO_ALLOW_UNAUTH=1#SHORT_SHA=${SHORT_SHA}#_SET_ENV_VARS=CONNPASS_MCP_URL=${CONNPASS_MCP_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true#_SET_SECRETS=GOOGLE_API_KEY=ter-google-api-key-dev:latest,LANGFUSE_PUBLIC_KEY=ter-langfuse-public-dev:latest,LANGFUSE_SECRET_KEY=ter-langfuse-secret-dev:latest,LANGFUSE_BASEURL=ter-langfuse-baseurl-dev:latest#_ENV=dev#_TEAM_LABEL=tech-event-royale"

submit "3/4 ter-planner" \
	"_DOCKERFILE=infra/cloud-run/dockerfiles/planner.Dockerfile#_IMAGE_NAME=ter-planner#_RESOURCE_KIND=service#_RESOURCE_NAME=ter-planner#_SERVICE_ACCOUNT=runtime-planner@${PROJECT_ID}.iam.gserviceaccount.com#_INGRESS=all#_ALLOW_UNAUTH=#_NO_ALLOW_UNAUTH=1#SHORT_SHA=${SHORT_SHA}#_SET_ENV_VARS=ES_AGENT_CARD_URL=${ES_AGENT_CARD_URL},CONNECT_AGENT_CARD_URL=${CONNECT_AGENT_CARD_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true,GITHUB_SKILLS_REPO=Tomatio13/hackthon_agent_skills,GITHUB_SKILLS_REF=main#_SET_SECRETS=ES_NODE=ter-es-url-dev:latest,GOOGLE_API_KEY=ter-google-api-key-dev:latest,GITHUB_PERSONAL_ACCESS_TOKEN=ter-github-pat-dev:latest,LANGFUSE_PUBLIC_KEY=ter-langfuse-public-dev:latest,LANGFUSE_SECRET_KEY=ter-langfuse-secret-dev:latest,LANGFUSE_BASEURL=ter-langfuse-baseurl-dev:latest#_REQUIRE_PLANNER_GUARDS=1#_ENV=dev#_TEAM_LABEL=tech-event-royale"

submit "4/4 ter-web" \
	"_DOCKERFILE=infra/cloud-run/dockerfiles/web.Dockerfile#_IMAGE_NAME=ter-web#_RESOURCE_KIND=service#_RESOURCE_NAME=ter-web#_SERVICE_ACCOUNT=runtime-web@${PROJECT_ID}.iam.gserviceaccount.com#_INGRESS=all#_ALLOW_UNAUTH=1#_NO_ALLOW_UNAUTH=#SHORT_SHA=${SHORT_SHA}#_SET_ENV_VARS=PLANNER_URL=${PLANNER_URL},INSIGHT_URL=${WEB_INSIGHT_URL},CONNECT_URL=${WEB_CONNECT_URL},SKILLS_ROOT=/app/skills-repo,GITHUB_SKILLS_REPO=Tomatio13/hackthon_agent_skills,GITHUB_SKILLS_REF=main#_SET_SECRETS=ES_NODE=ter-es-url-dev:latest,CONNPASS_API_KEY=ter-connpass-api-key-dev:latest,GITHUB_PERSONAL_ACCESS_TOKEN=ter-github-pat-dev:latest#_RUN_CHAT_SMOKE=1#_ENV=dev#_TEAM_LABEL=tech-event-royale"

echo "=== ALL DEPLOYS COMPLETE ==="
