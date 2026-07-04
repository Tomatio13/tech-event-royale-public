#!/usr/bin/env bash
# ter-connpass-sync を手動実行する（connpass → Elasticsearch 同期）
#
# 使い方:
#   ./infra/cloud-run/scripts/run-connpass-sync.sh
#   PROJECT_ID=my-project REGION=asia-northeast1 ./infra/cloud-run/scripts/run-connpass-sync.sh
#   ./infra/cloud-run/scripts/run-connpass-sync.sh --no-wait
#
set -euo pipefail

JOB_NAME="${JOB_NAME:-ter-connpass-sync}"
PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-asia-northeast1}"
WAIT=1

usage() {
	cat <<EOF
usage: $(basename "$0") [--no-wait] [--project PROJECT_ID] [--region REGION]

Cloud Run Job ${JOB_NAME} を実行し、connpass イベントを ES に同期する。

環境変数:
  PROJECT_ID  GCP プロジェクト（未指定時は gcloud の current project）
  REGION      リージョン（既定: asia-northeast1）
  JOB_NAME    ジョブ名（既定: ter-connpass-sync）
EOF
}

while [[ $# -gt 0 ]]; do
	case "$1" in
	--no-wait)
		WAIT=0
		shift
		;;
	--project)
		PROJECT_ID="${2:?--project requires a value}"
		shift 2
		;;
	--region)
		REGION="${2:?--region requires a value}"
		shift 2
		;;
	-h | --help)
		usage
		exit 0
		;;
	*)
		echo "ERROR: unknown argument: $1" >&2
		usage >&2
		exit 2
		;;
	esac
done

if [[ -z "${PROJECT_ID}" || "${PROJECT_ID}" == "(unset)" ]]; then
	echo "ERROR: PROJECT_ID is not set. export PROJECT_ID=... or gcloud config set project ..." >&2
	exit 1
fi

echo "Executing ${JOB_NAME}"
echo "  project=${PROJECT_ID}"
echo "  region=${REGION}"
echo "  wait=${WAIT}"

args=(
	run jobs execute "${JOB_NAME}"
	--project="${PROJECT_ID}"
	--region="${REGION}"
)

if [[ "${WAIT}" -eq 1 ]]; then
	args+=(--wait)
fi

gcloud "${args[@]}"

if [[ "${WAIT}" -eq 1 ]]; then
	echo
	echo "Done. Recent executions:"
	gcloud run jobs executions list \
		--project="${PROJECT_ID}" \
		--region="${REGION}" \
		--job="${JOB_NAME}" \
		--limit=3
fi
