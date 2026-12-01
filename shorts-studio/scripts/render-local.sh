#!/usr/bin/env bash
# CPU render for Codespaces or any machine without an NVIDIA GPU: software WebGL (swangle) +
# libx264. Uses the same chunking, muxing and A/V verification as scripts/render-t4.sh, so a
# clean local render is a meaningful check of everything except the GPU itself. Slow at 60 fps.
#   bash scripts/render-local.sh --comp=<CompId> [--res=1080p|2k|preview] [--chunk=300]
#        [--concurrency=N] [--seconds=S] [--rebuild] [--fresh-frames]
#   --seconds=S renders only the first S seconds to out/<CompId>_<res>_cpu_<S>s.mp4 (quick sync check).
set -euo pipefail

COMP=""; RES="1080p"; CHUNK=300; CONCURRENCY=""; REBUILD=0; FRESH_FRAMES=0; LIMIT_SECS=""
for arg in "$@"; do
  case "$arg" in
    --comp=*) COMP="${arg#*=}" ;;
    --res=*) RES="${arg#*=}" ;;
    --chunk=*) CHUNK="${arg#*=}" ;;
    --concurrency=*) CONCURRENCY="${arg#*=}" ;;
    --seconds=*) LIMIT_SECS="${arg#*=}" ;;
    --rebuild) REBUILD=1 ;;
    --fresh-frames) FRESH_FRAMES=1 ;;
    -h|--help) sed -n '2,7p' "$0"; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; exit 2 ;;
  esac
done

STUDIO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$STUDIO_DIR"
# shellcheck source=lib/render-common.sh
source scripts/lib/render-common.sh

validate_comp_id "$COMP"
if [[ "$RES" == preview ]]; then WIDTH=360; HEIGHT=640; else set_resolution "$RES"; fi
[[ "$CHUNK" =~ ^[1-9][0-9]*$ ]] || die "--chunk must be a positive integer"
[[ -z "$CONCURRENCY" || "$CONCURRENCY" =~ ^[1-9][0-9]*$ ]] || die "--concurrency must be a positive integer"
[[ -z "$LIMIT_SECS" || "$LIMIT_SECS" =~ ^[1-9][0-9]*$ ]] || die "--seconds must be a positive integer"
[[ -d node_modules ]] || die "Run: bash scripts/setup-codespace.sh"
mkdir -p out .tools

# Prefer a system FFmpeg with libx264; otherwise use the FFmpeg that ships with Remotion.
FFMPEG="$(command -v ffmpeg || true)"; FFPROBE="$(command -v ffprobe || true)"
if [[ -z "$FFMPEG" ]] || ! "$FFMPEG" -hide_banner -encoders 2>/dev/null | grep -q libx264; then
  printf '#!/bin/sh\nexec npx --no-install remotion ffmpeg "$@"\n' > .tools/remotion-ffmpeg
  printf '#!/bin/sh\nexec npx --no-install remotion ffprobe "$@"\n' > .tools/remotion-ffprobe
  chmod +x .tools/remotion-ffmpeg .tools/remotion-ffprobe
  FFMPEG="$STUDIO_DIR/.tools/remotion-ffmpeg"; FFPROBE="$STUDIO_DIR/.tools/remotion-ffprobe"
fi
[[ -n "$FFPROBE" ]] || FFPROBE="$STUDIO_DIR/.tools/remotion-ffprobe"

step "1/4 Fresh timeline + Tone.Offline audio for $COMP"
ensure_built "$COMP" "$REBUILD"
TOTAL_FRAMES="$(limit_frames "$(timeline_field "$COMP" durationInFrames)" "$LIMIT_SECS")"
AUDIO_FILE="public/$(timeline_field "$COMP" audioFile)"

step "2/4 Bundle"
npx remotion bundle src/index.ts --out-dir=out/bundle --log=warn

step "3/4 Render $TOTAL_FRAMES frames @ ${WIDTH}x${HEIGHT} on the CPU (swangle)"
FRAMES="out/frames/$COMP-$RES-cpu"
OUTPUT="out/${COMP}_${RES}_cpu${LIMIT_SECS:+_${LIMIT_SECS}s}.mp4"
STAMP="$(cat src/compositions/"$COMP"/timeline.json "$AUDIO_FILE" <(find src -type f -name '*.ts*' -print0 | sort -z | xargs -0 cat) | sha256sum | cut -c1-16)-$RES-swangle"
[[ $FRESH_FRAMES -eq 1 && -d "$FRAMES" ]] && find "$FRAMES" -mindepth 1 -delete
prepare_frames_dir "$FRAMES" "$STAMP"
STARTED=$(date +%s)
render_frames out/bundle "$COMP" "$RES" swangle headless-shell "$CHUNK" "$FRAMES" "$TOTAL_FRAMES" "$CONCURRENCY"
echo "Frames rendered in $(( $(date +%s) - STARTED ))s"

step "4/4 Encode (libx264) + mux audio + verify"
mux_video "$FFMPEG" "$FRAMES" "$AUDIO_FILE" libx264 "$RES" "$OUTPUT" "$TOTAL_FRAMES"
verify_output "$OUTPUT" "$FFPROBE" "$TOTAL_FRAMES" "$WIDTH" "$HEIGHT"
printf '\n\033[1;32mDone (CPU render, not GPU-accelerated): %s/%s\033[0m\n' "$STUDIO_DIR" "$OUTPUT"
