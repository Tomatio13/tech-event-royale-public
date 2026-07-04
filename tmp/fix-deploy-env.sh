#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID=tech-event-royale-dev
REGION=asia-northeast1
ENV=dev
TEAM_LABEL=tech-event-royale
IMAGE_TAG=manual-20260703-055340
REPO=tech-event-royale
AR_BASE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}"
ES_MCP_URL="http://35.243.104.195:8080/mcp"

WEB_SA="runtime-web@${PROJECT_ID}.iam.gserviceaccount.com"
PLANNER_SA="runtime-planner@${PROJECT_ID}.iam.gserviceaccount.com"
INSIGHT_SA="runtime-insight@${PROJECT_ID}.iam.gserviceaccount.com"
CONNECT_SA="runtime-connect@${PROJECT_ID}.iam.gserviceaccount.com"

current_url() {
	local service="$1"
	gcloud run services describe "${service}" \
		--project="${PROJECT_ID}" \
		--region="${REGION}" \
		--format="value(status.url)"
}

CONNPASS_MCP_BASE_URL="$(current_url ter-connpass-mcp)"
INSIGHT_URL="$(current_url ter-insight)"
CONNECT_URL="$(current_url ter-connect)"
PLANNER_URL="$(current_url ter-planner)"
CONNPASS_MCP_URL="${CONNPASS_MCP_BASE_URL}/mcp"
ES_AGENT_CARD_URL="${INSIGHT_URL}/api/.well-known/es-agent/agent-card.json"
CONNECT_AGENT_CARD_URL="${CONNECT_URL}/api/.well-known/connect-agent/agent-card.json"

echo "IMAGE_TAG=${IMAGE_TAG}"
echo "ES_AGENT_CARD_URL=${ES_AGENT_CARD_URL}"

gcloud run deploy ter-insight \
	--project="${PROJECT_ID}" \
	--region="${REGION}" \
	--image="${AR_BASE}/ter-insight:${IMAGE_TAG}" \
	--service-account="${INSIGHT_SA}" \
	--no-allow-unauthenticated \
	--ingress=all \
	--min-instances=0 \
	--memory=1Gi \
	--cpu=1 \
	--concurrency=1 \
	--set-env-vars="ES_MCP_URL=${ES_MCP_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true" \
	--set-secrets="ES_URL=ter-es-url-${ENV}:latest,GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest" \
	--update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"

gcloud run deploy ter-connect \
	--project="${PROJECT_ID}" \
	--region="${REGION}" \
	--image="${AR_BASE}/ter-connect:${IMAGE_TAG}" \
	--service-account="${CONNECT_SA}" \
	--no-allow-unauthenticated \
	--ingress=all \
	--min-instances=0 \
	--memory=1Gi \
	--cpu=1 \
	--concurrency=1 \
	--set-env-vars="CONNPASS_MCP_URL=${CONNPASS_MCP_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true" \
	--set-secrets="GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest" \
	--update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"

gcloud run deploy ter-planner \
	--project="${PROJECT_ID}" \
	--region="${REGION}" \
	--image="${AR_BASE}/ter-planner:${IMAGE_TAG}" \
	--service-account="${PLANNER_SA}" \
	--no-allow-unauthenticated \
	--ingress=all \
	--min-instances=0 \
	--memory=1Gi \
	--cpu=1 \
	--concurrency=1 \
	--set-env-vars="ES_AGENT_CARD_URL=${ES_AGENT_CARD_URL},CONNECT_AGENT_CARD_URL=${CONNECT_AGENT_CARD_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true,GITHUB_SKILLS_REPO=Tomatio13/hackthon_agent_skills,GITHUB_SKILLS_REF=main" \
	--set-secrets="ES_NODE=ter-es-url-${ENV}:latest,GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest,GITHUB_PERSONAL_ACCESS_TOKEN=ter-github-pat-${ENV}:latest" \
	--update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"

gcloud run deploy ter-web \
	--project="${PROJECT_ID}" \
	--region="${REGION}" \
	--image="${AR_BASE}/ter-web:${IMAGE_TAG}" \
	--service-account="${WEB_SA}" \
	--allow-unauthenticated \
	--ingress=all \
	--min-instances=0 \
	--memory=1Gi \
	--cpu=1 \
	--concurrency=80 \
	--set-env-vars="PLANNER_URL=${PLANNER_URL},INSIGHT_URL=${INSIGHT_URL},CONNECT_URL=${CONNECT_URL},SKILLS_ROOT=/app/skills-repo,GITHUB_SKILLS_REPO=Tomatio13/hackthon_agent_skills,GITHUB_SKILLS_REF=main" \
	--set-secrets="ES_NODE=ter-es-url-${ENV}:latest,CONNPASS_API_KEY=ter-connpass-api-key-${ENV}:latest,GITHUB_PERSONAL_ACCESS_TOKEN=ter-github-pat-${ENV}:latest" \
	--update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"

echo
echo "=== verify MODEL ==="
for svc in ter-insight ter-connect ter-planner; do
	rev=$(gcloud run services describe "$svc" --project="$PROJECT_ID" --region="$REGION" --format='value(status.latestReadyRevisionName)')
	model=$(gcloud run revisions describe "$rev" --project="$PROJECT_ID" --region="$REGION" --format="yaml(spec.containers[0].env)" | awk '/name: MODEL/{getline; print}' | sed 's/.*value: //')
	pct=$(gcloud run services describe "$svc" --project="$PROJECT_ID" --region="$REGION" --format="value(status.traffic[0].percent)")
	echo "$svc: MODEL=$model traffic=${pct}% revision=$rev"
done

WEB_URL="$(current_url ter-web)"
echo "WEB_URL=${WEB_URL}"
