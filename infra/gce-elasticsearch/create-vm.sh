#!/usr/bin/env bash

set -euo pipefail

: "${PROJECT_ID:?PROJECT_ID is required}"
: "${REGION:?REGION is required}"

ZONE="${ZONE:-${REGION}-a}"
INSTANCE_NAME="${INSTANCE_NAME:-tech-event-es}"
MACHINE_TYPE="${MACHINE_TYPE:-e2-small}"
BOOT_DISK_SIZE_GB="${BOOT_DISK_SIZE_GB:-30}"
NETWORK_TAG="${NETWORK_TAG:-tech-event-es}"

rtk gcloud compute instances create "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --zone="${ZONE}" \
  --machine-type="${MACHINE_TYPE}" \
  --boot-disk-type=pd-standard \
  --boot-disk-size="${BOOT_DISK_SIZE_GB}" \
  --image-family=debian-12 \
  --image-project=debian-cloud \
  --tags="${NETWORK_TAG}" \
  --metadata=enable-oslogin=true
