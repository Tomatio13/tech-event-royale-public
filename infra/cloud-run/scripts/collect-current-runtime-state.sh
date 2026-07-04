#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"

GCLOUD_BIN="${GCLOUD_BIN:-}"
if [[ -z "${GCLOUD_BIN}" ]]; then
  if command -v gcloud >/dev/null 2>&1; then
    GCLOUD_BIN="$(command -v gcloud)"
  else
    echo "ERROR: gcloud not found. Set GCLOUD_BIN explicitly." >&2
    exit 1
  fi
fi

PROJECT_ID="${PROJECT_ID:-}"
REGION="${REGION:-}"
ENV_NAME="${ENV:-}"
OUTPUT_DIR=""
INCLUDE_SECRET_VALUES="0"

usage() {
  cat <<'EOF'
Usage:
  collect-current-runtime-state.sh --project <PROJECT_ID> --region <REGION> [options]

Options:
  --project <PROJECT_ID>         GCP project id
  --region <REGION>              Cloud Run / Scheduler region
  --env <ENV>                    Environment suffix like dev/prod. Default: infer from labels
  --output-dir <DIR>             Output directory. Default: ./tmp/runtime-state-<timestamp>
  --include-secret-values        Resolve and record current secret values too
  --help                         Show this help

Outputs:
  exports.sh                     Reusable export commands
  report.md                      Human-readable snapshot
  raw/*.json                     Raw gcloud describe outputs
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --project)
      PROJECT_ID="${2:-}"
      shift 2
      ;;
    --region)
      REGION="${2:-}"
      shift 2
      ;;
    --env)
      ENV_NAME="${2:-}"
      shift 2
      ;;
    --output-dir)
      OUTPUT_DIR="${2:-}"
      shift 2
      ;;
    --include-secret-values)
      INCLUDE_SECRET_VALUES="1"
      shift
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ -z "${PROJECT_ID}" || -z "${REGION}" ]]; then
  echo "ERROR: --project and --region are required" >&2
  usage >&2
  exit 1
fi

timestamp="$(date '+%Y%m%d-%H%M%S')"
if [[ -z "${OUTPUT_DIR}" ]]; then
  OUTPUT_DIR="${ROOT_DIR}/tmp/runtime-state-${timestamp}"
fi
RAW_DIR="${OUTPUT_DIR}/raw"
mkdir -p "${RAW_DIR}"

SERVICES=(
  "ter-web"
  "ter-planner"
  "ter-insight"
  "ter-connect"
  "ter-connpass-mcp"
)
JOBS=("ter-connpass-sync")
SCHEDULERS=("ter-sync-scheduler")
SECRETS=(
  "ter-es-url"
  "ter-connpass-api-key"
  "ter-google-api-key"
  "ter-es-api-key"
  "ter-github-pat"
  "ter-langfuse-public"
  "ter-langfuse-secret"
  "ter-langfuse-baseurl"
)

run_gcloud() {
  CLOUDSDK_CORE_DISABLE_PROMPTS=1 "${GCLOUD_BIN}" "$@"
}

save_json() {
  local target="$1"
  shift
  run_gcloud "$@" --format=json > "${target}"
}

json_get() {
  local file="$1"
  local expr="$2"
  python3 - "$file" "$expr" <<'PY'
import json
import sys

path = sys.argv[1]
expr = sys.argv[2].strip()
with open(path, "r", encoding="utf-8") as f:
    data = json.load(f)

value = data
if expr:
    for part in expr.split("."):
        if part == "":
            continue
        if "[" in part and part.endswith("]"):
            name, idx = part[:-1].split("[", 1)
            if name:
                value = value.get(name, None)
            if value is None:
                break
            value = value[int(idx)]
        else:
            if isinstance(value, dict):
                value = value.get(part, None)
            else:
                value = None
        if value is None:
            break

if value is None:
    sys.exit(0)
if isinstance(value, (dict, list)):
    print(json.dumps(value, ensure_ascii=False))
else:
    print(value)
PY
}

json_env_value() {
  local file="$1"
  local env_name="$2"
  python3 - "$file" "$env_name" <<'PY'
import json
import sys

path = sys.argv[1]
target = sys.argv[2]
with open(path, "r", encoding="utf-8") as f:
    data = json.load(f)

envs = (
    data.get("spec", {})
    .get("template", {})
    .get("spec", {})
    .get("containers", [{}])[0]
    .get("env", [])
)

for item in envs:
    if item.get("name") != target:
        continue
    if "value" in item:
        print(item["value"])
    elif "valueSource" in item:
        secret = (
            item["valueSource"]
            .get("secretKeyRef", {})
            .get("secret")
        )
        version = (
            item["valueSource"]
            .get("secretKeyRef", {})
            .get("version")
        )
        if secret:
          print(f"secret:{secret}:{version or 'latest'}")
    elif "valueFrom" in item:
        secret = (
            item["valueFrom"]
            .get("secretKeyRef", {})
            .get("name")
        )
        key = (
            item["valueFrom"]
            .get("secretKeyRef", {})
            .get("key")
        )
        if secret:
            print(f"secret:{secret}:{key or 'latest'}")
    break
PY
}

json_label_value() {
  local file="$1"
  local label_name="$2"
  python3 - "$file" "$label_name" <<'PY'
import json
import sys

path = sys.argv[1]
target = sys.argv[2]
with open(path, "r", encoding="utf-8") as f:
    data = json.load(f)

labels = data.get("metadata", {}).get("labels", {})
value = labels.get(target, "")
if value:
    print(value)
PY
}

escape_shell() {
  python3 - "$1" <<'PY'
import shlex
import sys
print(shlex.quote(sys.argv[1]))
PY
}

secret_latest_value() {
  local secret_name="$1"
  run_gcloud secrets versions access latest \
    --project="${PROJECT_ID}" \
    --secret="${secret_name}" 2>/dev/null || true
}

save_json "${RAW_DIR}/service-ter-web.json" run services describe ter-web --project="${PROJECT_ID}" --region="${REGION}"

for service in "${SERVICES[@]}"; do
  save_json "${RAW_DIR}/service-${service}.json" \
    run services describe "${service}" \
    --project="${PROJECT_ID}" \
    --region="${REGION}"
  save_json "${RAW_DIR}/service-${service}-iam.json" \
    run services get-iam-policy "${service}" \
    --project="${PROJECT_ID}" \
    --region="${REGION}"
done

for job in "${JOBS[@]}"; do
  save_json "${RAW_DIR}/job-${job}.json" \
    run jobs describe "${job}" \
    --project="${PROJECT_ID}" \
    --region="${REGION}"
  save_json "${RAW_DIR}/job-${job}-iam.json" \
    run jobs get-iam-policy "${job}" \
    --project="${PROJECT_ID}" \
    --region="${REGION}"
done

for scheduler in "${SCHEDULERS[@]}"; do
  if run_gcloud scheduler jobs describe "${scheduler}" \
    --project="${PROJECT_ID}" \
    --location="${REGION}" \
    --format=json > "${RAW_DIR}/scheduler-${scheduler}.json" 2>/dev/null; then
    :
  else
    echo '{}' > "${RAW_DIR}/scheduler-${scheduler}.json"
  fi
done

save_json "${RAW_DIR}/service-accounts.json" \
  iam service-accounts list \
  --project="${PROJECT_ID}"

save_json "${RAW_DIR}/secrets.json" \
  secrets list \
  --project="${PROJECT_ID}"

service_web_file="${RAW_DIR}/service-ter-web.json"
service_planner_file="${RAW_DIR}/service-ter-planner.json"
service_insight_file="${RAW_DIR}/service-ter-insight.json"
service_connect_file="${RAW_DIR}/service-ter-connect.json"
service_connpass_mcp_file="${RAW_DIR}/service-ter-connpass-mcp.json"
job_sync_file="${RAW_DIR}/job-ter-connpass-sync.json"
scheduler_file="${RAW_DIR}/scheduler-ter-sync-scheduler.json"

TEAM_LABEL="$(json_label_value "${service_web_file}" "team")"
if [[ -z "${TEAM_LABEL}" ]]; then
  TEAM_LABEL="tech-event-royale"
fi

if [[ -z "${ENV_NAME}" ]]; then
  ENV_NAME="$(json_label_value "${service_web_file}" "env")"
fi
if [[ -z "${ENV_NAME}" ]]; then
  ENV_NAME="dev"
fi

WEB_URL="$(json_get "${service_web_file}" "status.url")"
PLANNER_URL="$(json_get "${service_planner_file}" "status.url")"
INSIGHT_URL="$(json_get "${service_insight_file}" "status.url")"
CONNECT_URL="$(json_get "${service_connect_file}" "status.url")"
CONNPASS_MCP_BASE_URL="$(json_get "${service_connpass_mcp_file}" "status.url")"

WEB_SA="$(json_get "${service_web_file}" "spec.template.spec.serviceAccountName")"
PLANNER_SA="$(json_get "${service_planner_file}" "spec.template.spec.serviceAccountName")"
INSIGHT_SA="$(json_get "${service_insight_file}" "spec.template.spec.serviceAccountName")"
CONNECT_SA="$(json_get "${service_connect_file}" "spec.template.spec.serviceAccountName")"
JOB_SA="$(json_get "${job_sync_file}" "spec.template.spec.template.spec.serviceAccountName")"

WEB_IMAGE="$(json_get "${service_web_file}" "spec.template.spec.containers[0].image")"
REPO="$(python3 - "$WEB_IMAGE" <<'PY'
import sys
image = sys.argv[1]
parts = image.split("/")
print(parts[2] if len(parts) > 2 else "tech-event-royale")
PY
)"
AR_BASE="$(python3 - "$WEB_IMAGE" <<'PY'
import sys
image = sys.argv[1]
parts = image.split("/")
if len(parts) >= 3:
    print("/".join(parts[:3]))
PY
)"
IMAGE_TAG="$(python3 - "$WEB_IMAGE" <<'PY'
import sys
image = sys.argv[1]
if ":" in image:
    print(image.rsplit(":", 1)[1])
PY
)"

ES_MCP_URL="$(json_env_value "${service_insight_file}" "ES_MCP_URL")"
CONNPASS_MCP_URL="$(json_env_value "${service_connect_file}" "CONNPASS_MCP_URL")"
ES_AGENT_CARD_URL="$(json_env_value "${service_planner_file}" "ES_AGENT_CARD_URL")"
CONNECT_AGENT_CARD_URL="$(json_env_value "${service_planner_file}" "CONNECT_AGENT_CARD_URL")"
SCHEDULER_SCHEDULE="$(json_get "${scheduler_file}" "schedule")"
SCHEDULER_TIME_ZONE="$(json_get "${scheduler_file}" "timeZone")"
SCHEDULER_URI="$(json_get "${scheduler_file}" "httpTarget.uri")"
SCHEDULER_NAME="ter-sync-scheduler"
SCHEDULER_SA="$(json_get "${scheduler_file}" "httpTarget.oauthToken.serviceAccountEmail")"
if [[ -z "${SCHEDULER_SA}" ]]; then
  SCHEDULER_SA="$(json_get "${scheduler_file}" "httpTarget.oidcToken.serviceAccountEmail")"
fi

ES_NODE_REF="$(json_env_value "${service_web_file}" "ES_NODE")"
ES_URL_REF="$(json_env_value "${service_insight_file}" "ES_URL")"
CONNPASS_API_KEY_REF="$(json_env_value "${service_web_file}" "CONNPASS_API_KEY")"
GOOGLE_API_KEY_REF="$(json_env_value "${service_planner_file}" "GOOGLE_API_KEY")"
GITHUB_PAT_REF="$(json_env_value "${service_planner_file}" "GITHUB_PERSONAL_ACCESS_TOKEN")"
LANGFUSE_PUBLIC_REF="$(json_env_value "${service_planner_file}" "LANGFUSE_PUBLIC_KEY")"
LANGFUSE_SECRET_REF="$(json_env_value "${service_planner_file}" "LANGFUSE_SECRET_KEY")"
LANGFUSE_BASEURL_REF="$(json_env_value "${service_planner_file}" "LANGFUSE_BASEURL")"

ES_URL_VALUE=""
if [[ "${INCLUDE_SECRET_VALUES}" == "1" ]]; then
  ES_URL_VALUE="$(secret_latest_value "ter-es-url-${ENV_NAME}")"
fi

STATIC_IP_ADDRESS=""
if [[ -n "${ES_MCP_URL}" ]]; then
  STATIC_IP_ADDRESS="$(python3 - "${ES_MCP_URL}" <<'PY'
import sys
from urllib.parse import urlparse
u = urlparse(sys.argv[1])
print(u.hostname or "")
PY
)"
fi

EXPORTS_FILE="${OUTPUT_DIR}/exports.sh"
REPORT_FILE="${OUTPUT_DIR}/report.md"

{
  echo "#!/usr/bin/env bash"
  echo "set -euo pipefail"
  echo
  echo "# Generated by infra/cloud-run/scripts/collect-current-runtime-state.sh"
  echo "# Generated at ${timestamp}"
  echo
  echo "export PROJECT_ID=$(escape_shell "${PROJECT_ID}")"
  echo "export REGION=$(escape_shell "${REGION}")"
  echo "export ENV=$(escape_shell "${ENV_NAME}")"
  echo "export TEAM_LABEL=$(escape_shell "${TEAM_LABEL}")"
  echo "export REPO=$(escape_shell "${REPO}")"
  echo "export IMAGE_TAG=$(escape_shell "${IMAGE_TAG}")"
  echo "export AR_BASE=$(escape_shell "${AR_BASE}")"
  echo
  echo "export WEB_SA=$(escape_shell "${WEB_SA}")"
  echo "export PLANNER_SA=$(escape_shell "${PLANNER_SA}")"
  echo "export INSIGHT_SA=$(escape_shell "${INSIGHT_SA}")"
  echo "export CONNECT_SA=$(escape_shell "${CONNECT_SA}")"
  echo "export JOB_SA=$(escape_shell "${JOB_SA}")"
  if [[ -n "${SCHEDULER_SA}" ]]; then
    echo "export SCHEDULER_SA=$(escape_shell "${SCHEDULER_SA}")"
  else
    echo "# export SCHEDULER_SA='scheduler-runner@${PROJECT_ID}.iam.gserviceaccount.com'"
  fi
  echo
  if [[ -n "${STATIC_IP_ADDRESS}" ]]; then
    echo "export STATIC_IP_ADDRESS=$(escape_shell "${STATIC_IP_ADDRESS}")"
  else
    echo "# export STATIC_IP_ADDRESS='<es-vm-ip>'"
  fi
  if [[ -n "${ES_MCP_URL}" ]]; then
    echo "export ES_MCP_URL=$(escape_shell "${ES_MCP_URL}")"
  fi
  if [[ -n "${CONNPASS_MCP_URL}" ]]; then
    echo "export CONNPASS_MCP_URL=$(escape_shell "${CONNPASS_MCP_URL}")"
  fi
  if [[ -n "${INSIGHT_URL}" ]]; then
    echo "export INSIGHT_URL=$(escape_shell "${INSIGHT_URL}")"
  fi
  if [[ -n "${CONNECT_URL}" ]]; then
    echo "export CONNECT_URL=$(escape_shell "${CONNECT_URL}")"
  fi
  if [[ -n "${PLANNER_URL}" ]]; then
    echo "export PLANNER_URL=$(escape_shell "${PLANNER_URL}")"
  fi
  if [[ -n "${WEB_URL}" ]]; then
    echo "export WEB_URL=$(escape_shell "${WEB_URL}")"
  fi
  if [[ -n "${ES_AGENT_CARD_URL}" ]]; then
    echo "export ES_AGENT_CARD_URL=$(escape_shell "${ES_AGENT_CARD_URL}")"
  fi
  if [[ -n "${CONNECT_AGENT_CARD_URL}" ]]; then
    echo "export CONNECT_AGENT_CARD_URL=$(escape_shell "${CONNECT_AGENT_CARD_URL}")"
  fi
  if [[ -n "${SCHEDULER_NAME}" ]]; then
    echo "export SCHEDULER_NAME=$(escape_shell "${SCHEDULER_NAME}")"
  fi
  if [[ -n "${SCHEDULER_SCHEDULE}" ]]; then
    echo "export SCHEDULER_SCHEDULE=$(escape_shell "${SCHEDULER_SCHEDULE}")"
  fi
  if [[ -n "${SCHEDULER_TIME_ZONE}" ]]; then
    echo "export SCHEDULER_TIME_ZONE=$(escape_shell "${SCHEDULER_TIME_ZONE}")"
  fi
  if [[ -n "${SCHEDULER_URI}" ]]; then
    echo "export RUN_JOB_URI=$(escape_shell "${SCHEDULER_URI}")"
  fi
  echo
  echo "# Secret references found in current deploy"
  echo "# ES_NODE -> ${ES_NODE_REF:-missing}"
  echo "# ES_URL -> ${ES_URL_REF:-missing}"
  echo "# CONNPASS_API_KEY -> ${CONNPASS_API_KEY_REF:-missing}"
  echo "# GOOGLE_API_KEY -> ${GOOGLE_API_KEY_REF:-missing}"
  echo "# GITHUB_PERSONAL_ACCESS_TOKEN -> ${GITHUB_PAT_REF:-missing}"
  echo "# LANGFUSE_PUBLIC_KEY -> ${LANGFUSE_PUBLIC_REF:-missing}"
  echo "# LANGFUSE_SECRET_KEY -> ${LANGFUSE_SECRET_REF:-missing}"
  echo "# LANGFUSE_BASEURL -> ${LANGFUSE_BASEURL_REF:-missing}"
  if [[ "${INCLUDE_SECRET_VALUES}" == "1" && -n "${ES_URL_VALUE}" ]]; then
    echo
    echo "# Resolved secret values"
    echo "export ES_URL=$(escape_shell "${ES_URL_VALUE}")"
  fi
} > "${EXPORTS_FILE}"
chmod +x "${EXPORTS_FILE}"

{
  echo "# Current Runtime State"
  echo
  echo "- generated_at: \`${timestamp}\`"
  echo "- project: \`${PROJECT_ID}\`"
  echo "- region: \`${REGION}\`"
  echo "- env: \`${ENV_NAME}\`"
  echo "- include_secret_values: \`${INCLUDE_SECRET_VALUES}\`"
  echo
  echo "## Export Snapshot"
  echo
  echo "See [exports.sh](./exports.sh)."
  echo
  echo "## Service URLs"
  echo
  echo "- \`ter-web\`: \`${WEB_URL}\`"
  echo "- \`ter-planner\`: \`${PLANNER_URL}\`"
  echo "- \`ter-insight\`: \`${INSIGHT_URL}\`"
  echo "- \`ter-connect\`: \`${CONNECT_URL}\`"
  echo "- \`ter-connpass-mcp\`: \`${CONNPASS_MCP_BASE_URL}\`"
  echo
  echo "## Runtime Identities"
  echo
  echo "- \`WEB_SA\`: \`${WEB_SA}\`"
  echo "- \`PLANNER_SA\`: \`${PLANNER_SA}\`"
  echo "- \`INSIGHT_SA\`: \`${INSIGHT_SA}\`"
  echo "- \`CONNECT_SA\`: \`${CONNECT_SA}\`"
  echo "- \`JOB_SA\`: \`${JOB_SA}\`"
  echo "- \`SCHEDULER_SA\`: \`${SCHEDULER_SA:-missing}\`"
  echo
  echo "## Key Runtime Values"
  echo
  echo "- \`ES_MCP_URL\`: \`${ES_MCP_URL:-missing}\`"
  echo "- \`CONNPASS_MCP_URL\`: \`${CONNPASS_MCP_URL:-missing}\`"
  echo "- \`ES_AGENT_CARD_URL\`: \`${ES_AGENT_CARD_URL:-missing}\`"
  echo "- \`CONNECT_AGENT_CARD_URL\`: \`${CONNECT_AGENT_CARD_URL:-missing}\`"
  echo "- \`RUN_JOB_URI\`: \`${SCHEDULER_URI:-missing}\`"
  echo
  echo "## Secret References"
  echo
  echo "- \`ES_NODE\`: \`${ES_NODE_REF:-missing}\`"
  echo "- \`ES_URL\`: \`${ES_URL_REF:-missing}\`"
  echo "- \`CONNPASS_API_KEY\`: \`${CONNPASS_API_KEY_REF:-missing}\`"
  echo "- \`GOOGLE_API_KEY\`: \`${GOOGLE_API_KEY_REF:-missing}\`"
  echo "- \`GITHUB_PERSONAL_ACCESS_TOKEN\`: \`${GITHUB_PAT_REF:-missing}\`"
  echo "- \`LANGFUSE_PUBLIC_KEY\`: \`${LANGFUSE_PUBLIC_REF:-missing}\`"
  echo "- \`LANGFUSE_SECRET_KEY\`: \`${LANGFUSE_SECRET_REF:-missing}\`"
  echo "- \`LANGFUSE_BASEURL\`: \`${LANGFUSE_BASEURL_REF:-missing}\`"
  echo
  echo "## Scheduler"
  echo
  echo "- name: \`${SCHEDULER_NAME}\`"
  echo "- schedule: \`${SCHEDULER_SCHEDULE:-missing}\`"
  echo "- time_zone: \`${SCHEDULER_TIME_ZONE:-missing}\`"
  echo "- target_uri: \`${SCHEDULER_URI:-missing}\`"
  echo
  echo "## Raw Files"
  echo
  for service in "${SERVICES[@]}"; do
    echo "- \`raw/service-${service}.json\`"
    echo "- \`raw/service-${service}-iam.json\`"
  done
  for job in "${JOBS[@]}"; do
    echo "- \`raw/job-${job}.json\`"
    echo "- \`raw/job-${job}-iam.json\`"
  done
  for scheduler in "${SCHEDULERS[@]}"; do
    echo "- \`raw/scheduler-${scheduler}.json\`"
  done
  echo "- \`raw/service-accounts.json\`"
  echo "- \`raw/secrets.json\`"
} > "${REPORT_FILE}"

echo "Wrote snapshot:"
echo "  ${OUTPUT_DIR}"
echo
echo "Main files:"
echo "  ${EXPORTS_FILE}"
echo "  ${REPORT_FILE}"
