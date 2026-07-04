#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
status=0

check_file() {
  local path="$1"
  if [[ -f "$root/$path" ]]; then
    printf 'PASS %s\n' "$path"
  else
    printf 'FAIL %s\n' "$path"
    status=1
  fi
}

check_pattern_absent() {
  local path="$1"
  local pattern="$2"
  if grep -R -n -- "$pattern" "$root/$path" >/dev/null 2>&1; then
    printf 'WARN %s contains %s\n' "$path" "$pattern"
    status=1
  else
    printf 'PASS %s missing %s\n' "$path" "$pattern"
  fi
}

check_file "infra/cloud-run/cloudbuild.yaml"
check_file "infra/cloud-run/mcp-images.md"
check_file "infra/cloud-run/triggers/create-commands.md"
check_file "infra/cloud-run/preflight.md"
check_file "infra/cloud-run/dockerfiles/web.Dockerfile"
check_file "infra/cloud-run/dockerfiles/planner.Dockerfile"
check_file "infra/cloud-run/dockerfiles/insight.Dockerfile"
check_file "infra/cloud-run/dockerfiles/connect.Dockerfile"
check_file "infra/cloud-run/dockerfiles/connpass-sync.Dockerfile"

check_pattern_absent "infra/cloud-run/triggers" "<project-id>"
check_pattern_absent "infra/cloud-run/triggers" "<team-name>"
check_pattern_absent "infra/cloud-run/triggers" "example.run.app"

exit "$status"
