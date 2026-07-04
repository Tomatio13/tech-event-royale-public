#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
OUT_DIR="${ROOT_DIR}/tmp/video-check"
OUT_FILE="${OUT_DIR}/video-script-storyboard.mp4"
FONT_FILE="/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"

mkdir -p "${OUT_DIR}"

ffmpeg -y \
  -loop 1 -framerate 30 -t 8 -i "${ROOT_DIR}/docs/html/images/tech-event-royale-header.png" \
  -loop 1 -framerate 30 -t 10 -i "${ROOT_DIR}/tmp/video-check/discovery-wait.png" \
  -loop 1 -framerate 30 -t 10 -i "${ROOT_DIR}/tmp/video-check/discovery-wait.png" \
  -loop 1 -framerate 30 -t 10 -i "${ROOT_DIR}/tmp/video-check/discovery-wait.png" \
  -loop 1 -framerate 30 -t 10 -i "${ROOT_DIR}/tmp/video-check/chat-wait.png" \
  -loop 1 -framerate 30 -t 12 -i "${ROOT_DIR}/docs/html/svg/self-improvement-loop.png" \
  -loop 1 -framerate 30 -t 10 -i "${ROOT_DIR}/tmp/video-check/evolution.png" \
  -loop 1 -framerate 30 -t 8 -i "${ROOT_DIR}/tmp/video-check/ops-wait.png" \
  -loop 1 -framerate 30 -t 10 -i "${ROOT_DIR}/tmp/video-check/chat-wait.png" \
  -loop 1 -framerate 30 -t 10 -i "${ROOT_DIR}/tmp/video-check/ops-wait.png" \
  -loop 1 -framerate 30 -t 8 -i "${ROOT_DIR}/docs/html/svg/gcp-architecture.png" \
  -loop 1 -framerate 30 -t 7 -i "${ROOT_DIR}/docs/html/svg/two-tier-architecture.png" \
  -loop 1 -framerate 30 -t 9 -i "${ROOT_DIR}/tmp/video-check/discovery-wait.png" \
  -filter_complex "\
[0:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,format=yuv420p,setsar=1[v0];\
[1:v]scale=1280:-1,crop=1280:720:0:0,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=430:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='課題提起':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='イベントが多いほど 比較軸が必要':fontcolor=white:fontsize=24:x=66:y=88[v1];\
[2:v]scale=1280:-1,crop=1280:720:0:640,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=430:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='Discovery':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='日程やタグで候補を絞り込む':fontcolor=white:fontsize=24:x=66:y=88[v2];\
[3:v]scale=1280:-1,crop=1280:720:0:1280,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=530:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='Ask AI':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='Gemini Nano で画面内要約':fontcolor=white:fontsize=24:x=66:y=88[v3];\
[4:v]scale=1280:-1,crop=1280:720:0:320,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=540:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='未対応の質問':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='初心者向けか 実践向けかで比べたい':fontcolor=white:fontsize=24:x=66:y=88[v4];\
[5:v]scale=1180:-1,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=white,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=620:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='自己改善ループ':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='要望から SKILL.md を生成して提案':fontcolor=white:fontsize=24:x=66:y=88[v5];\
[6:v]scale=1280:-1,crop=1280:720:0:0,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=600:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='Human in the Loop':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='承認後にだけ本番へ反映':fontcolor=white:fontsize=24:x=66:y=88[v6];\
[7:v]scale=1280:-1,crop=1280:720:0:0,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=520:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='自動デプロイ':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='Ops で同期や履歴を確認':fontcolor=white:fontsize=24:x=66:y=88[v7];\
[8:v]scale=1280:-1,crop=1280:720:0:320,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=640:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='Chat':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='OpenUI がテーブルやグラフを動的に描画':fontcolor=white:fontsize=24:x=66:y=88[v8];\
[9:v]scale=1280:-1,crop=1280:720:0:520,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=610:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='Ops':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='change_log と FinOps を一元監視':fontcolor=white:fontsize=24:x=66:y=88[v9];\
[10:v]scale=1180:620:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=white,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=640:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='本番品質の設計':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='Cloud Run と A2A と MCP':fontcolor=white:fontsize=24:x=66:y=88[v10];\
[11:v]scale=1180:620:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=white,format=yuv420p,setsar=1,\
drawbox=x=40:y=34:w=680:h=92:color=black@0.55:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='安全な拡張':fontcolor=white:fontsize=32:x=66:y=52,\
drawtext=fontfile=${FONT_FILE}:text='Agent Skills 隔離 と Human in the Loop':fontcolor=white:fontsize=24:x=66:y=88[v11];\
[12:v]scale=1280:-1,crop=1280:720:0:180,format=yuv420p,setsar=1,\
drawbox=x=70:y=430:w=1140:h=200:color=black@0.62:t=fill,\
drawtext=fontfile=${FONT_FILE}:text='つくる  Gemini Enterprise Agent Platform と A2A':fontcolor=white:fontsize=28:x=110:y=470,\
drawtext=fontfile=${FONT_FILE}:text='まわす  Skill生成 から 人間承認 そして Cloud Build':fontcolor=white:fontsize=28:x=110:y=525,\
drawtext=fontfile=${FONT_FILE}:text='とどける  Cloud Run のスケーラブルな実行基盤':fontcolor=white:fontsize=28:x=110:y=580,\
drawtext=fontfile=${FONT_FILE}:text='https://tech-event-royale.asia-northeast1.run.app/':fontcolor=#bfdbfe:fontsize=20:x=110:y=635,\
drawtext=fontfile=${FONT_FILE}:text='https://github.com/Tomatio13/tech-event-royale':fontcolor=#bfdbfe:fontsize=20:x=110:y=665[v12];\
[v0][v1][v2][v3][v4][v5][v6][v7][v8][v9][v10][v11][v12]concat=n=13:v=1:a=0[v]" \
  -map "[v]" \
  -r 30 \
  -c:v libx264 \
  -pix_fmt yuv420p \
  -movflags +faststart \
  "${OUT_FILE}"

echo "created: ${OUT_FILE}"
