#!/usr/bin/env bash
set -euo pipefail

require_env() {
	local name="$1"
	if [[ -z "${!name:-}" ]]; then
		echo "ERROR: ${name} is not set" >&2
		exit 1
	fi
}

require_env PROJECT_ID
require_env REGION
require_env ENV
require_env IMAGE_TAG
require_env TEAM_LABEL
require_env ES_MCP_URL

REPO="${REPO:-tech-event-royale}"
AR_BASE="${AR_BASE:-${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}}"

WEB_SA="${WEB_SA:-runtime-web@${PROJECT_ID}.iam.gserviceaccount.com}"
PLANNER_SA="${PLANNER_SA:-runtime-planner@${PROJECT_ID}.iam.gserviceaccount.com}"
INSIGHT_SA="${INSIGHT_SA:-runtime-insight@${PROJECT_ID}.iam.gserviceaccount.com}"
CONNECT_SA="${CONNECT_SA:-runtime-connect@${PROJECT_ID}.iam.gserviceaccount.com}"
VPC_CONNECTOR="${VPC_CONNECTOR:-}"
VPC_EGRESS="${VPC_EGRESS:-}"

current_url() {
	local service="$1"
	local urls_json
	urls_json="$(
		gcloud run services describe "${service}" \
			--project="${PROJECT_ID}" \
			--region="${REGION}" \
			--format="value(metadata.annotations.'run.googleapis.com/urls')"
	)"

	if [[ -n "${urls_json}" ]]; then
		URLS_JSON="${urls_json}" python3 - <<'PY'
import json
import os

raw = os.environ.get("URLS_JSON", "").strip()
if not raw:
    raise SystemExit(1)

urls = json.loads(raw)
for url in urls:
    if "asia-northeast1.run.app" in url:
        print(url)
        raise SystemExit(0)

if urls:
    print(urls[0])
PY
		return
	fi

	gcloud run services describe "${service}" \
		--project="${PROJECT_ID}" \
		--region="${REGION}" \
		--format="value(status.url)"
}

current_urls_json() {
	local service="$1"
	gcloud run services describe "${service}" \
		--project="${PROJECT_ID}" \
		--region="${REGION}" \
		--format="value(metadata.annotations.'run.googleapis.com/urls')"
}

json_hosts() {
	URLS_JSON="$1" python3 - <<'PY'
import json
import os
from urllib.parse import urlparse

raw = os.environ.get("URLS_JSON", "").strip()
urls = json.loads(raw) if raw else []
hosts = [urlparse(url).hostname for url in urls if urlparse(url).hostname]
print(",".join(hosts))
PY
}

json_origins() {
	URLS_JSON="$1" python3 - <<'PY'
import json
import os

raw = os.environ.get("URLS_JSON", "").strip()
urls = json.loads(raw) if raw else []
print(",".join(urls))
PY
}

CONNPASS_MCP_BASE_URL="$(current_url ter-connpass-mcp)"
INSIGHT_URL="$(current_url ter-insight)"
CONNECT_URL="$(current_url ter-connect)"
CONNPASS_MCP_URLS_JSON="$(current_urls_json ter-connpass-mcp)"

if [[ -z "${CONNPASS_MCP_BASE_URL}" || -z "${INSIGHT_URL}" || -z "${CONNECT_URL}" ]]; then
	echo "ERROR: failed to resolve one or more current Cloud Run URLs" >&2
	exit 1
fi

CONNPASS_MCP_URL="${CONNPASS_MCP_BASE_URL}/mcp"
ES_AGENT_CARD_URL="${INSIGHT_URL}/api/.well-known/es-agent/agent-card.json"
CONNECT_AGENT_CARD_URL="${CONNECT_URL}/api/.well-known/connect-agent/agent-card.json"
CONNPASS_ALLOWED_HOSTS="$(json_hosts "${CONNPASS_MCP_URLS_JSON}")"
CONNPASS_ALLOWED_ORIGINS="$(json_origins "${CONNPASS_MCP_URLS_JSON}")"
CONNPASS_MCP_ENV_VARS="^@^NODE_ENV=production@MCP_HTTP_MODE=true@MCP_HTTP_PORT=3000@MCP_ALLOWED_HOSTS=${CONNPASS_ALLOWED_HOSTS}@MCP_ALLOWED_ORIGINS=${CONNPASS_ALLOWED_ORIGINS}"

echo "Using values:"
echo "  PROJECT_ID=${PROJECT_ID}"
echo "  REGION=${REGION}"
echo "  IMAGE_TAG=${IMAGE_TAG}"
echo "  AR_BASE=${AR_BASE}"
echo "  ES_MCP_URL=${ES_MCP_URL}"
echo "  CONNPASS_MCP_URL=${CONNPASS_MCP_URL}"
echo "  CONNPASS_ALLOWED_HOSTS=${CONNPASS_ALLOWED_HOSTS}"
echo "  CONNPASS_ALLOWED_ORIGINS=${CONNPASS_ALLOWED_ORIGINS}"
echo "  ES_AGENT_CARD_URL=${ES_AGENT_CARD_URL}"
echo "  CONNECT_AGENT_CARD_URL=${CONNECT_AGENT_CARD_URL}"
echo "  VPC_CONNECTOR=${VPC_CONNECTOR:-<none>}"
echo "  VPC_EGRESS=${VPC_EGRESS:-<none>}"

vpc_flags=()
if [[ -n "${VPC_CONNECTOR}" ]]; then
	vpc_flags+=(--vpc-connector="${VPC_CONNECTOR}")
fi
if [[ -n "${VPC_EGRESS}" ]]; then
	vpc_flags+=(--vpc-egress="${VPC_EGRESS}")
fi

gcloud run deploy ter-connpass-mcp \
	--project="${PROJECT_ID}" \
	--region="${REGION}" \
	--image="${AR_BASE}/ter-connpass-mcp:${IMAGE_TAG}" \
	--service-account="${CONNECT_SA}" \
	--no-allow-unauthenticated \
	--ingress=internal \
	--min-instances=0 \
	--memory=512Mi \
	--cpu=1 \
	--port=3000 \
	--set-env-vars="${CONNPASS_MCP_ENV_VARS}" \
	--set-secrets="CONNPASS_API_KEY=ter-connpass-api-key-${ENV}:latest" \
	--update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"

gcloud run services add-iam-policy-binding ter-connpass-mcp \
	--project="${PROJECT_ID}" \
	--region="${REGION}" \
	--member="serviceAccount:${CONNECT_SA}" \
	--role="roles/run.invoker"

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
	"${vpc_flags[@]}" \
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
	"${vpc_flags[@]}" \
	--set-env-vars="CONNPASS_MCP_URL=${CONNPASS_MCP_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true" \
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
	"${vpc_flags[@]}" \
	--set-env-vars="ES_AGENT_CARD_URL=${ES_AGENT_CARD_URL},CONNECT_AGENT_CARD_URL=${CONNECT_AGENT_CARD_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true" \
	--set-secrets="ES_NODE=ter-es-url-${ENV}:latest,GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest" \
	--update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"

echo
echo "Done. Next:"
echo "  curl -fsS \"\${WEB_URL}/api/chat\" -H 'content-type: application/json' -d '{\"messages\":[{\"role\":\"user\",\"content\":\"最新のAIイベントを3件教えて\"}]}' | head"
