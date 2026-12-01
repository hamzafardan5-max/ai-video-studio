#!/usr/bin/env bash
# Google Colab (Tesla T4) renderer for shorts-studio.
#   bash scripts/render-t4.sh --comp=<CompId> [--res=1080p|2k] [--codec=h264|hevc]
#        [--chunk=600] [--concurrency=N] [--seconds=S] [--rebuild] [--skip-install]
#        [--fresh-frames] [--allow-cpu-webgl]
#   bash scripts/render-t4.sh --probe-only [--res=1080p|2k]
#
# --probe-only runs steps 1-5 and 7 (GPU, deps, NVENC h264+hevc test encodes, WebGL probe of every
# --gl backend), writes out/t4-probe_<res>.report.json and renders nothing. Use it on a first T4.
# --seconds=S renders only the first S seconds (throughput sample) to <CompId>_<res>_<codec>_<S>s.mp4.
#
# Pipeline: nvidia-smi -> system deps + NVIDIA ICDs -> Node 22 -> FFmpeg with a working NVENC
# (tested with the exact production flags) -> npm deps + Chrome for Testing -> fresh timeline/audio
# -> bundle + probe which --gl backend gives an NVIDIA WebGL renderer -> chunked JPEG frames ->
# NVENC encode + WAV mux -> verify frames/fps/resolution/A-V sync -> JSON render report.
# A report is written on every exit, including failures (out/<...>.failed.report.json).
set -Eeuo pipefail

SKILL_VERSION="0.3.0"
COMP=""; RES="1080p"; CODEC="h264"; CHUNK=600; CONCURRENCY=""; REBUILD=0; SKIP_INSTALL=0
FRESH_FRAMES=0; ALLOW_CPU=0; PROBE_ONLY=0; LIMIT_SECS=""
for arg in "$@"; do
  case "$arg" in
    --comp=*) COMP="${arg#*=}" ;;
    --res=*) RES="${arg#*=}" ;;
    --codec=*) CODEC="${arg#*=}" ;;
    --chunk=*) CHUNK="${arg#*=}" ;;
    --concurrency=*) CONCURRENCY="${arg#*=}" ;;
    --seconds=*) LIMIT_SECS="${arg#*=}" ;;
    --rebuild) REBUILD=1 ;;
    --skip-install) SKIP_INSTALL=1 ;;
    --fresh-frames) FRESH_FRAMES=1 ;;
    --allow-cpu-webgl) ALLOW_CPU=1 ;;
    --probe-only) PROBE_ONLY=1 ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; exit 2 ;;
  esac
done

STUDIO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$STUDIO_DIR"
# shellcheck source=lib/render-common.sh
source scripts/lib/render-common.sh
SUDO=""; [[ $EUID -ne 0 ]] && SUDO="sudo"

[[ $PROBE_ONLY -eq 1 && -z "$COMP" ]] && COMP="Test"
validate_comp_id "$COMP"
set_resolution "$RES"
[[ "$CHUNK" =~ ^[1-9][0-9]*$ ]] || die "--chunk must be a positive integer"
[[ -z "$CONCURRENCY" || "$CONCURRENCY" =~ ^[1-9][0-9]*$ ]] || die "--concurrency must be a positive integer"
[[ -z "$LIMIT_SECS" || "$LIMIT_SECS" =~ ^[1-9][0-9]*$ ]] || die "--seconds must be a positive integer"
case "$CODEC" in
  h264) ENCODER=h264_nvenc ;;
  hevc) ENCODER=hevc_nvenc ;;
  *) die "--codec must be h264 or hevc" ;;
esac
mkdir -p out/logs .tools
RUN_STARTED=$(date +%s)

if [[ $PROBE_ONLY -eq 1 ]]; then
  BASE="out/t4-probe_${RES}"
  OUTPUT=""
else
  BASE="out/${COMP}_${RES}_${CODEC}${LIMIT_SECS:+_${LIMIT_SECS}s}"
  OUTPUT="$BASE.mp4"
fi
LOG="out/logs/$(basename "$BASE").log"
PROBES_FILE="out/.gl-probes.json"
rm -f "$PROBES_FILE" out/.gl-backend out/.gl-renderer
: > "$LOG"
exec > >(tee -a "$LOG") 2>&1

# Facts collected as the run progresses; every exit path reports whatever is known so far.
GPU_NAME=""; DRIVER_VERSION=""; FFMPEG=""; FFMPEG_VERSION=""; NVENC_VERIFIED=false; ENCODER_TESTS=""
GL_BACKEND=""; GL_RENDERER=""; WEBGL_ON_GPU=""; TOTAL_FRAMES=""; FRAMES_SECONDS=""; ENCODE_SECONDS=""
VERIFY=""; PEAK_GPU=""; PEAK_ENC=""; PEAK_VRAM=""; MON_PID=""; REPORT_DONE=0

write_report() {
  local status="$1" file="$2" code="${3:-0}"
  REPORT_FILE="$file" REPORT_STATUS="$status" REPORT_SKILL_VERSION="$SKILL_VERSION" \
  REPORT_COMP="$COMP" REPORT_RES="$RES" REPORT_CODEC="$CODEC" REPORT_LIMIT_SECS="$LIMIT_SECS" \
  REPORT_OUTPUT="$([[ $status == ok ]] && echo "$OUTPUT" || true)" \
  REPORT_FAILED_STEP="$CURRENT_STEP" REPORT_ERROR="$LAST_ERROR" REPORT_EXIT_CODE="$code" \
  REPORT_GPU_NAME="$GPU_NAME" REPORT_DRIVER="$DRIVER_VERSION" \
  REPORT_PEAK_GPU="$PEAK_GPU" REPORT_PEAK_ENC="$PEAK_ENC" REPORT_PEAK_VRAM="$PEAK_VRAM" \
  REPORT_GL_BACKEND="$GL_BACKEND" REPORT_GL_RENDERER="$GL_RENDERER" REPORT_WEBGL_ON_GPU="$WEBGL_ON_GPU" \
  REPORT_PROBES_FILE="$PROBES_FILE" REPORT_ENCODER="$ENCODER" REPORT_FFMPEG_VERSION="$FFMPEG_VERSION" \
  REPORT_FFMPEG_PATH="$FFMPEG" REPORT_NVENC_VERIFIED="$NVENC_VERIFIED" REPORT_ENCODER_TESTS="$ENCODER_TESTS" \
  REPORT_FRAMES="$TOTAL_FRAMES" REPORT_FRAMES_SECONDS="$FRAMES_SECONDS" REPORT_ENCODE_SECONDS="$ENCODE_SECONDS" \
  REPORT_TOTAL_SECONDS="$(( $(date +%s) - RUN_STARTED ))" REPORT_VERIFY="$VERIFY" REPORT_LOG="$LOG" \
    node scripts/lib/write-report.mjs || echo "WARNING: could not write $file" >&2
  REPORT_DONE=1
}

on_exit() {
  local code=$?
  [[ -n "$MON_PID" ]] && kill "$MON_PID" 2>/dev/null || true
  if [[ $code -ne 0 && $REPORT_DONE -eq 0 ]]; then
    [[ -n "$LAST_ERROR" ]] || LAST_ERROR="exit code $code"
    write_report failed "$BASE.failed.report.json" "$code"
    echo "Failure report: $STUDIO_DIR/$BASE.failed.report.json (failed at: ${CURRENT_STEP:-startup})"
  fi
}
trap on_exit EXIT
trap 'LAST_ERROR="${LAST_ERROR:-command failed (exit $?) at line $LINENO: $BASH_COMMAND}"' ERR

# Colab ships the NVIDIA userspace libraries here; Chromium and FFmpeg must be able to load them.
export LD_LIBRARY_PATH="/usr/lib64-nvidia:/usr/local/nvidia/lib64:${LD_LIBRARY_PATH:-}"
export NVIDIA_DRIVER_CAPABILITIES=all

step "1/9 GPU check (nvidia-smi)"
command -v nvidia-smi >/dev/null || die "nvidia-smi not found. In Colab: Runtime > Change runtime type > T4 GPU."
nvidia-smi
GPU_NAME="$(nvidia-smi --query-gpu=name --format=csv,noheader | head -n1)"
DRIVER_VERSION="$(nvidia-smi --query-gpu=driver_version --format=csv,noheader | head -n1)"
echo "GPU: $GPU_NAME (driver $DRIVER_VERSION)"
[[ "$GPU_NAME" == *T4* ]] || warn "Expected a Tesla T4, got '$GPU_NAME'. Continuing on this NVIDIA GPU."

if [[ $SKIP_INSTALL -eq 0 ]]; then
  step "2/9 System dependencies (Chromium libs, Vulkan/EGL loaders)"
  export DEBIAN_FRONTEND=noninteractive
  $SUDO apt-get update -qq
  ASOUND=libasound2; apt-cache show libasound2t64 >/dev/null 2>&1 && ASOUND=libasound2t64
  $SUDO apt-get install -y -qq --no-install-recommends \
    ca-certificates curl xz-utils gnupg fonts-liberation \
    libnss3 libdbus-1-3 libatk1.0-0 "$ASOUND" libxrandr2 libxkbcommon-dev libxfixes3 \
    libxcomposite1 libxdamage1 libcups2 libgbm-dev libpangocairo-1.0-0 libatk-bridge2.0-0 \
    libdrm2 libxshmfence1 libx11-xcb1 libgtk-3-0 \
    libvulkan1 vulkan-tools libegl1 libgl1 libglvnd0 >/dev/null

  find_lib() {
    local d
    for d in /usr/lib64-nvidia /usr/lib/x86_64-linux-gnu /usr/local/nvidia/lib64; do
      [[ -e "$d/$1" ]] && { echo "$d/$1"; return 0; }
    done
    ldconfig -p | awk -v n="$1" '$1==n {print $NF; exit}'
  }
  GLX_NV="$(find_lib libGLX_nvidia.so.0 || true)"
  EGL_NV="$(find_lib libEGL_nvidia.so.0 || true)"
  echo "libGLX_nvidia: ${GLX_NV:-not found}   libEGL_nvidia: ${EGL_NV:-not found}"
  if [[ -n "$GLX_NV" && ! -e /usr/share/vulkan/icd.d/nvidia_icd.json && ! -e /etc/vulkan/icd.d/nvidia_icd.json ]]; then
    $SUDO mkdir -p /usr/share/vulkan/icd.d
    printf '{"file_format_version":"1.0.0","ICD":{"library_path":"%s","api_version":"1.3.0"}}\n' "$GLX_NV" | $SUDO tee /usr/share/vulkan/icd.d/nvidia_icd.json >/dev/null
    echo "Registered NVIDIA Vulkan ICD -> $GLX_NV"
  fi
  if [[ -n "$EGL_NV" && ! -e /usr/share/glvnd/egl_vendor.d/10_nvidia.json ]]; then
    $SUDO mkdir -p /usr/share/glvnd/egl_vendor.d
    printf '{"file_format_version":"1.0.0","ICD":{"library_path":"%s"}}\n' "$EGL_NV" | $SUDO tee /usr/share/glvnd/egl_vendor.d/10_nvidia.json >/dev/null
    echo "Registered NVIDIA EGL vendor -> $EGL_NV"
  fi
  vulkaninfo --summary 2>/dev/null | grep -E 'deviceName|driverName|apiVersion' \
    || echo "(vulkaninfo could not enumerate devices; EGL/ANGLE backends will still be probed)"

  step "3/9 Node.js 22"
  if ! node -v 2>/dev/null | grep -Eq '^v(2[2-9]|[3-9][0-9])\.'; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | $SUDO -E bash - >/dev/null
    $SUDO apt-get install -y -qq nodejs >/dev/null
  fi
  node -v; npm -v
else
  step "2-3/9 Skipping system + Node install (--skip-install)"
fi

step "4/9 FFmpeg with a working $ENCODER"
# Tests the exact encoder flags used for the final encode, so an FFmpeg that only supports
# older NVENC presets or a newer NVENC API than this driver offers is rejected here.
#   test_encoder <ffmpeg> [encoder]
test_encoder() {
  local ff="$1" enc="${2:-$ENCODER}" probe_dir
  probe_dir="$(mktemp -d)"
  "$ff" -hide_banner -loglevel error -f lavfi -i "testsrc2=size=${WIDTH}x${HEIGHT}:rate=60" -frames:v 60 \
    -q:v 3 "$probe_dir/frame_%06d.jpeg" || return 1
  "$ff" -hide_banner -loglevel error -f lavfi -i "sine=frequency=440:sample_rate=48000:duration=1" "$probe_dir/a.wav" || return 1
  mux_video "$ff" "$probe_dir" "$probe_dir/a.wav" "$enc" "$RES" "$probe_dir/test.mp4" >/dev/null 2>"$probe_dir/err.log" \
    || { sed -n '1,3p' "$probe_dir/err.log" >&2; return 1; }
  find "$probe_dir" -mindepth 1 -delete; rmdir "$probe_dir"
}
for cand in "$(command -v ffmpeg || true)" "$STUDIO_DIR/.tools/ffmpeg/bin/ffmpeg"; do
  [[ -n "$cand" && -x "$cand" ]] || continue
  echo "Testing $cand ($("$cand" -hide_banner -version | head -n1 | cut -d' ' -f1-3))"
  if test_encoder "$cand"; then FFMPEG="$cand"; break; fi
done
if [[ -z "$FFMPEG" && $SKIP_INSTALL -eq 0 ]] && ! command -v ffmpeg >/dev/null; then
  $SUDO apt-get install -y -qq ffmpeg >/dev/null || true
  if command -v ffmpeg >/dev/null && test_encoder "$(command -v ffmpeg)"; then FFMPEG="$(command -v ffmpeg)"; fi
fi
if [[ -z "$FFMPEG" ]]; then
  # Static builds: asset names rotate with releases, so ask the release API for current names.
  mapfile -t BUILDS < <(curl -fsSL https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/tags/latest 2>/dev/null \
    | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{for(const a of JSON.parse(s).assets)if(/linux64-gpl(-[\d.]+)?\.tar\.xz$/.test(a.name))console.log(a.browser_download_url)}catch{}})" \
    | sort -rV)
  BUILDS+=("https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz")
  for url in "${BUILDS[@]}"; do
    echo "Trying static FFmpeg: ${url##*/}"
    mkdir -p .tools/ffmpeg-try && find .tools/ffmpeg-try -mindepth 1 -delete
    curl -fsSL -o .tools/ffmpeg.tar.xz "$url" || continue
    tar -xJf .tools/ffmpeg.tar.xz -C .tools/ffmpeg-try --strip-components=1 && rm -f .tools/ffmpeg.tar.xz
    if test_encoder "$STUDIO_DIR/.tools/ffmpeg-try/bin/ffmpeg"; then
      [[ -d .tools/ffmpeg ]] && find .tools/ffmpeg -mindepth 1 -delete && rmdir .tools/ffmpeg
      mv .tools/ffmpeg-try .tools/ffmpeg
      FFMPEG="$STUDIO_DIR/.tools/ffmpeg/bin/ffmpeg"
      break
    fi
  done
fi
[[ -n "$FFMPEG" ]] || die "No FFmpeg with a working $ENCODER for driver $DRIVER_VERSION. Check 'nvidia-smi' and the errors above."
NVENC_VERIFIED=true
FFPROBE="$(dirname "$FFMPEG")/ffprobe"; [[ -x "$FFPROBE" ]] || FFPROBE="$(command -v ffprobe)"
FFMPEG_VERSION="$("$FFMPEG" -hide_banner -version | head -n1)"
ENCODER_TESTS="$ENCODER=ok"
echo "Using $FFMPEG ($FFMPEG_VERSION) - $ENCODER verified with a real encode on the GPU"
if [[ $PROBE_ONLY -eq 1 ]]; then
  for other in h264_nvenc hevc_nvenc; do
    [[ "$other" == "$ENCODER" ]] && continue
    if test_encoder "$FFMPEG" "$other"; then ENCODER_TESTS+=",$other=ok"; else ENCODER_TESTS+=",$other=fail"; fi
    echo "Also tested $other: ${ENCODER_TESTS##*=}"
  done
fi

step "5/9 npm dependencies + Chrome for Testing"
if [[ $SKIP_INSTALL -eq 0 || ! -d node_modules ]]; then
  if [[ -f package-lock.json ]]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi
fi
npx remotion browser ensure --chrome-mode=chrome-for-testing

if [[ $PROBE_ONLY -eq 0 ]]; then
  step "6/9 Fresh timeline + Tone.Offline audio for $COMP"
  ensure_built "$COMP" "$REBUILD"
  TOTAL_FRAMES="$(limit_frames "$(timeline_field "$COMP" durationInFrames)" "$LIMIT_SECS")"
  AUDIO_FILE="public/$(timeline_field "$COMP" audioFile)"
  echo "$COMP: $TOTAL_FRAMES frames${LIMIT_SECS:+ (first ${LIMIT_SECS}s)}, audio $AUDIO_FILE"
fi

step "7/9 Bundle + verify headless Chromium WebGL runs on the NVIDIA GPU"
PROBE_ARGS=(--gl-candidates=vulkan,angle-egl,egl,angle --chrome-mode=chrome-for-testing
  --bundle-out=out/bundle --write-gl=out/.gl-backend --write-renderer=out/.gl-renderer --write-probes="$PROBES_FILE")
[[ $PROBE_ONLY -eq 1 ]] && PROBE_ARGS+=(--probe-all)
if node scripts/verify-gpu.mjs "${PROBE_ARGS[@]}"; then
  GL_BACKEND="$(cat out/.gl-backend)"
  GL_RENDERER="$(cat out/.gl-renderer)"
  WEBGL_ON_GPU=true
else
  WEBGL_ON_GPU=false
  if [[ $PROBE_ONLY -eq 1 ]]; then
    warn "No --gl backend reported an NVIDIA renderer. See $PROBES_FILE / the report."
  else
    [[ $ALLOW_CPU -eq 1 ]] || die "WebGL is not running on the NVIDIA GPU. Refusing to render on CPU (pass --allow-cpu-webgl to override)."
    warn "Falling back to software WebGL (swangle). Frames are rendered on the CPU; only encoding uses the GPU."
    GL_BACKEND="swangle"
    [[ -f out/bundle/index.html ]] || die "Bundle missing"
  fi
fi
[[ -n "$GL_BACKEND" ]] && { npx remotion gpu --chrome-mode=chrome-for-testing --gl="$GL_BACKEND" || true; }

if [[ $PROBE_ONLY -eq 1 ]]; then
  write_report probe-only "$BASE.report.json"
  printf '\n\033[1;32mProbe done: WebGL on GPU=%s (backend %s), NVENC tests: %s\033[0m\n' \
    "$WEBGL_ON_GPU" "${GL_BACKEND:-none}" "$ENCODER_TESTS"
  exit 0
fi

step "8/9 Render $COMP @ ${WIDTH}x${HEIGHT} 60fps (WebGL: $GL_BACKEND, chunks of $CHUNK frames)"
FRAMES="out/frames/$COMP-$RES"
GPU_LOG="out/logs/gpu-$COMP-$RES.csv"
STAMP="$(cat src/compositions/"$COMP"/timeline.json "$AUDIO_FILE" <(find src -type f -name '*.ts*' -print0 | sort -z | xargs -0 cat) | sha256sum | cut -c1-16)-$RES-$GL_BACKEND"
[[ $FRESH_FRAMES -eq 1 && -d "$FRAMES" ]] && find "$FRAMES" -mindepth 1 -delete
prepare_frames_dir "$FRAMES" "$STAMP"

nvidia-smi --query-gpu=timestamp,utilization.gpu,utilization.encoder,memory.used --format=csv,nounits -l 2 > "$GPU_LOG" &
MON_PID=$!
FRAMES_STARTED=$(date +%s)
render_frames out/bundle "$COMP" "$RES" "$GL_BACKEND" chrome-for-testing "$CHUNK" "$FRAMES" "$TOTAL_FRAMES" "$CONCURRENCY"
FRAMES_SECONDS=$(( $(date +%s) - FRAMES_STARTED ))
echo "Frames rendered in ${FRAMES_SECONDS}s"

step "9/9 Encode ($ENCODER) + mux audio + verify"
ENCODE_STARTED=$(date +%s)
mux_video "$FFMPEG" "$FRAMES" "$AUDIO_FILE" "$ENCODER" "$RES" "$OUTPUT" "$TOTAL_FRAMES"
ENCODE_SECONDS=$(( $(date +%s) - ENCODE_STARTED ))
kill "$MON_PID" 2>/dev/null || true; MON_PID=""
VERIFY="$(verify_output "$OUTPUT" "$FFPROBE" "$TOTAL_FRAMES" "$WIDTH" "$HEIGHT")"
echo "$VERIFY"
PEAKS="$(tail -n +2 "$GPU_LOG" | awk -F', *' '{u=$2+0; e=$3+0; m=$4+0; if(u>U)U=u; if(e>E)E=e; if(m>M)M=m} END {printf "%d %d %d", U, E, M}')"
read -r PEAK_GPU PEAK_ENC PEAK_VRAM <<<"$PEAKS"

rm -f "$BASE.failed.report.json"
write_report ok "$BASE.report.json"
echo "Peak GPU usage: GPU ${PEAK_GPU}%  NVENC ${PEAK_ENC}%  VRAM ${PEAK_VRAM} MiB"
printf '\n\033[1;32mDone: %s/%s (%s frames, WebGL=%s on %s, encoder=%s)\033[0m\n' \
  "$STUDIO_DIR" "$OUTPUT" "$TOTAL_FRAMES" "$GL_BACKEND" "$([[ $WEBGL_ON_GPU == true ]] && echo GPU || echo CPU)" "$ENCODER"
echo "Report: $STUDIO_DIR/$BASE.report.json"
