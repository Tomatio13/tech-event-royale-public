#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
OUT_DIR="${ROOT_DIR}/tmp/video-check/audio"
VIDEO_FILE="${ROOT_DIR}/tmp/video-check/video-script-storyboard.mp4"
NARRATION_WAV="${OUT_DIR}/narration-maya.wav"
NARRATION_MP4="${ROOT_DIR}/tmp/video-check/video-script-storyboard-narrated.mp4"

if [[ -z "${SONIOX_API_KEY:-}" ]]; then
  echo "SONIOX_API_KEY is not set" >&2
  exit 1
fi

mkdir -p "${OUT_DIR}"

SEGMENT_NAMES=(
  intro
  problem
  discovery
  ask_ai
  unmet_need
  self_improvement
  human_gate
  deploy
  chat
  ops
  architecture
  safety
  closing
)

SEGMENT_SECONDS=(
  8
  10
  10
  10
  10
  12
  10
  8
  10
  10
  8
  7
  9
)

SEGMENT_TEXTS=(
  "Tech Event Royaleです。もっとこう比べたいと頼むだけで、ダッシュボード自身が育っていきます。"
  "ITイベントが増えるほど、自分に合う一件を見つけるのは難しくなります。必要なのは、人それぞれの比較軸です。"
  "まずはディスカバリー画面です。日程やタグで候補を絞り込み、イベントを一覧と地図で俯瞰します。"
  "気になる傾向は、Ask AI にその場で聞けます。一次対応はブラウザ内の Gemini Nano が担います。"
  "たとえば、初心者向けか実践向けかで比べたい、と聞くと、まだ未対応なら比較できないと返します。"
  "そこで、その要望を自己改善ループに渡します。要望を仕様化し、SKILLエムディーの追加案として提案します。"
  "内容は人間がレビューして承認します。承認されるまで、本番には反映されません。"
  "承認後は、自動デプロイに進みます。運用画面から同期状況や反映履歴を確認できます。"
  "チャット画面では、OpenUI を使って、質問内容に応じたテーブルやグラフを動的に描画します。"
  "オプス画面では、同期状況、スキル配信履歴、利用コストを一元的に観測できます。"
  "裏側は、Cloud Run を中心に、A2A と MCP で疎結合に連携する構成です。"
  "拡張範囲を Agent Skills に限定し、Human in the Loop を挟むことで、安全に進化させます。"
  "Tech Event Royale は、イベントを観測し、要望から進化するダッシュボードです。"
)

generate_wav() {
  local text="$1"
  local out_file="$2"
  curl -sS \
    -o "${out_file}" \
    https://tts-rt.soniox.com/tts \
    -H "Authorization: Bearer ${SONIOX_API_KEY}" \
    -H "Content-Type: application/json" \
    --data-binary @- <<JSON
{"model":"tts-rt-v1","language":"ja","voice":"Maya","audio_format":"wav","sample_rate":24000,"text":"${text}"}
JSON
}

probe_duration() {
  ffprobe -v error -show_entries format=duration -of csv=p=0 "$1"
}

build_atempo_chain() {
  python3 - "$1" <<'PY'
import sys

ratio = float(sys.argv[1])
filters = []
while ratio > 2.0:
    filters.append("atempo=2.0")
    ratio /= 2.0
while ratio < 0.5:
    filters.append("atempo=0.5")
    ratio /= 0.5
filters.append(f"atempo={ratio:.6f}")
print(",".join(filters))
PY
}

fit_segment_to_slot() {
  local input_file="$1"
  local slot_seconds="$2"
  local output_file="$3"
  local raw_duration
  raw_duration="$(probe_duration "${input_file}")"

  python3 - "$raw_duration" "$slot_seconds" <<'PY' > "${OUT_DIR}/.cmp"
import sys
raw = float(sys.argv[1])
slot = float(sys.argv[2])
print("speedup" if raw > slot else "pad")
PY
  local mode
  mode="$(cat "${OUT_DIR}/.cmp")"

  if [[ "${mode}" == "speedup" ]]; then
    local ratio
    ratio="$(python3 - "$raw_duration" "$slot_seconds" <<'PY'
import sys
raw = float(sys.argv[1])
slot = float(sys.argv[2])
print(raw / slot)
PY
)"
    local chain
    chain="$(build_atempo_chain "${ratio}")"
    ffmpeg -y \
      -i "${input_file}" \
      -filter:a "${chain}" \
      -ar 24000 \
      -ac 1 \
      "${output_file}" >/dev/null 2>&1
  else
    local padded_input="${OUT_DIR}/.pad-input.wav"
    cp "${input_file}" "${padded_input}"
    local current_duration
    current_duration="$(probe_duration "${padded_input}")"
    local pad_seconds
    pad_seconds="$(python3 - "$current_duration" "$slot_seconds" <<'PY'
import sys
current = float(sys.argv[1])
slot = float(sys.argv[2])
print(max(slot - current, 0.0))
PY
)"
    ffmpeg -y \
      -i "${padded_input}" \
      -f lavfi -t "${pad_seconds}" -i anullsrc=r=24000:cl=mono \
      -filter_complex "[0:a][1:a]concat=n=2:v=0:a=1[a]" \
      -map "[a]" \
      -ar 24000 \
      -ac 1 \
      "${output_file}" >/dev/null 2>&1
    rm -f "${padded_input}"
  fi
}

concat_list="${OUT_DIR}/narration-files.txt"
: > "${concat_list}"

for i in "${!SEGMENT_NAMES[@]}"; do
  name="${SEGMENT_NAMES[$i]}"
  seconds="${SEGMENT_SECONDS[$i]}"
  text="${SEGMENT_TEXTS[$i]}"
  raw_file="${OUT_DIR}/${name}-raw.wav"
  slot_file="${OUT_DIR}/${name}-slot.wav"

  echo "Generating ${name}..."
  generate_wav "${text}" "${raw_file}"
  fit_segment_to_slot "${raw_file}" "${seconds}" "${slot_file}"
  printf "file '%s'\n" "${slot_file}" >> "${concat_list}"
done

ffmpeg -y \
  -f concat -safe 0 -i "${concat_list}" \
  -ar 24000 \
  -ac 1 \
  "${NARRATION_WAV}" >/dev/null 2>&1

ffmpeg -y \
  -i "${VIDEO_FILE}" \
  -i "${NARRATION_WAV}" \
  -map 0:v:0 \
  -map 1:a:0 \
  -c:v copy \
  -c:a aac \
  -b:a 128k \
  -shortest \
  "${NARRATION_MP4}" >/dev/null 2>&1

echo "created: ${NARRATION_WAV}"
echo "created: ${NARRATION_MP4}"
