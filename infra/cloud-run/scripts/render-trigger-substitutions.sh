#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "usage: $0 <env-file>" >&2
  exit 2
fi

env_file="$1"
if [[ ! -f "$env_file" ]]; then
  echo "env file not found: $env_file" >&2
  exit 2
fi

awk 'NF && $1 !~ /^#/ { print }' "$env_file" | paste -sd, -
