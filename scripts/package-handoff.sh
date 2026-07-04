#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PARENT_DIR="$(dirname "$ROOT_DIR")"
ARCHIVE_DIR="$ROOT_DIR/tmp/dist"
ARCHIVE_NAME="tech-event-royale-$(date +%Y-%m-%d).tar.gz"

mkdir -p "$ARCHIVE_DIR"
cd "$PARENT_DIR"

tar \
  --exclude='tech-event-royale/apps/*/node_modules' \
  --exclude='tech-event-royale/apps/web/.next' \
  --exclude='tech-event-royale/apps/*/.mastra' \
  --exclude='tech-event-royale/apps/*/.env' \
  --exclude='tech-event-royale/apps/*/.env.*' \
  --exclude='tech-event-royale/tmp/logs' \
  --exclude='tech-event-royale/tmp/run' \
  --exclude='tech-event-royale/tmp/dist' \
  --exclude='tech-event-royale/**/*.tsbuildinfo' \
  -czf "$ARCHIVE_DIR/$ARCHIVE_NAME" \
  tech-event-royale

echo "$ARCHIVE_DIR/$ARCHIVE_NAME"
