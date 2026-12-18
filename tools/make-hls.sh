#!/usr/bin/env bash
# Wandelt ein Video in HLS mit 3 Qualitätsstufen (1080p, 720p, 480p) um.
# Nutzung: tools/make-hls.sh eingabe.mp4 ausgabe-ordner
set -euo pipefail
IN="${1:?Eingabedatei fehlt}"
OUT="${2:?Ausgabeordner fehlt}"
mkdir -p "$OUT"

ffmpeg -y -i "$IN" \
  -filter_complex "[0:v]split=3[a][b][c];[a]scale=-2:1080[v1];[b]scale=-2:720[v2];[c]scale=-2:480[v3]" \
  -map "[v1]" -map "[v2]" -map "[v3]" -map 0:a? -map 0:a? -map 0:a? \
  -c:v libx264 -preset slow -profile:v high -pix_fmt yuv420p \
  -b:v:0 6000k -maxrate:v:0 6600k -bufsize:v:0 12000k \
  -b:v:1 3000k -maxrate:v:1 3300k -bufsize:v:1 6000k \
  -b:v:2 1200k -maxrate:v:2 1350k -bufsize:v:2 2400k \
  -force_key_frames "expr:gte(t,n_forced*2)" -sc_threshold 0 \
  -c:a aac -b:a 128k -ac 2 \
  -f hls -hls_time 6 -hls_playlist_type vod -hls_flags independent_segments \
  -hls_segment_filename "$OUT/%v/seg_%04d.ts" \
  -master_pl_name master.m3u8 \
  -var_stream_map "v:0,a:0,name:1080p v:1,a:1,name:720p v:2,a:2,name:480p" \
  "$OUT/%v/index.m3u8"

echo "Fertig: $OUT/master.m3u8"
