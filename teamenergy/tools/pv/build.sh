#!/bin/bash
# 30秒の紹介PVを書き出す → docs/TeamEnergy_紹介PV_30秒.mp4（1920×1080・30fps・H.264/AAC）
# 必要なもの: ffmpeg、node + playwright、python3 + numpy
set -euo pipefail
cd "$(dirname "$0")"
WORK="${1:-.cache/work}"; OUT="../../docs/TeamEnergy_紹介PV_30秒.mp4"
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
mkdir -p "$WORK"; bash prepare.sh
python3 music.py "$WORK/music.wav" & M=$!
[ -n "${SKIP_FRAMES:-}" ] || { rm -rf "$WORK/frames"; node render.js "$WORK/frames"; }
wait $M
[ "$(ls "$WORK/frames" | wc -l)" = 900 ] || { echo "画像が900枚そろっていません"; exit 1; }
# わずかな粒子を足して、空や光のグラデーションに縞が出ないようにする
ffmpeg -v error -y -framerate 30 -i "$WORK/frames/%04d.jpg" -i "$WORK/music.wav" \
  -vf "scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd,noise=alls=2:allf=t,format=yuv420p" \
  -c:v libx264 -preset medium -crf 19 -profile:v high -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
  -c:a aac -b:a 256k -t 30 -movflags +faststart -metadata title="Team Energy 紹介PV（30秒）" "$OUT"
echo "書き出し OK: $OUT"
