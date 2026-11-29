#!/usr/bin/env bash
# Impila la demo (metà superiore) sopra l'avatar (metà inferiore) in un unico video verticale 1080x1920.
# L'audio è quello dell'avatar; la durata è quella dell'avatar (la demo va in loop se è più corta).
#
#   scripts/impila.sh <demo.mp4> <avatar.mp4> <uscita.mp4> [adatta|riempi] [spostamento_avatar]
#
#   adatta  (default) la demo entra tutta, con bande scure sopra/sotto (giusto per registrazioni schermo 16:9)
#   riempi  la demo riempie la metà superiore e viene ritagliata ai lati (giusto per demo da telefono)
#   spostamento_avatar  0.0-1.0, dove tagliare l'avatar in verticale (0 = tieni l'alto, 0.5 = centro). Default 0.3
#
# Poi:  npm run footage <progetto> <uscita.mp4>   (trascrive in italiano e prepara lo storyboard)
set -euo pipefail
[ $# -ge 3 ] || { sed -n 2,11p "$0"; exit 1; }
DEMO=$1; AVATAR=$2; OUT=$3; MODE=${4:-adatta}; SHIFT=${5:-0.3}
BG='0x0b0d12'
if [ "$MODE" = riempi ]; then
  TOP="scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960"
else
  TOP="scale=1080:960:force_original_aspect_ratio=decrease,pad=1080:960:(ow-iw)/2:(oh-ih)/2:color=$BG"
fi
BOTTOM="scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960:(iw-1080)/2:(ih-960)*$SHIFT"
ffmpeg -hide_banner -loglevel error -y \
  -stream_loop -1 -i "$DEMO" -i "$AVATAR" \
  -filter_complex "[0:v]fps=30,${TOP},setsar=1[t];[1:v]fps=30,${BOTTOM},setsar=1[b];[t][b]vstack=inputs=2,format=yuv420p[v]" \
  -map '[v]' -map 1:a? -shortest -c:v libx264 -preset medium -crf 18 -c:a aac -b:a 192k -movflags +faststart "$OUT"
echo "Fatto: $OUT (1080x1920, demo sopra, avatar sotto)"
