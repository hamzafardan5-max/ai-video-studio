# Shared render steps for scripts/render-t4.sh (GPU) and scripts/render-local.sh (CPU).
# Source this file from a script that has `set -euo pipefail` and has cd'd into shorts-studio/.

CURRENT_STEP=""; LAST_ERROR=""
step() { CURRENT_STEP="$*"; printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33mWARNING: %s\033[0m\n' "$*" >&2; }
die() { LAST_ERROR="$*"; printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

# --seconds=S limits a render to the first S seconds (quick sync/throughput checks).
#   limit_frames <totalFrames> <seconds|empty>  -> prints the frame count to render
limit_frames() {
  local total="$1" secs="$2" n
  [[ -z "$secs" ]] && { echo "$total"; return; }
  n=$(( secs * 60 ))
  if (( n < total )); then echo "$n"; else echo "$total"; fi
}

# Resolution map. Must match src/engine/resolution.ts.
set_resolution() {
  case "$1" in
    1080p) WIDTH=1080; HEIGHT=1920 ;;
    2k)    WIDTH=1440; HEIGHT=2560 ;;
    *) die "--res must be 1080p or 2k" ;;
  esac
}

validate_comp_id() {
  [[ -n "$1" ]] || die "--comp=<CompId> is required"
  [[ "$1" =~ ^[A-Za-z][A-Za-z0-9-]{0,63}$ ]] || die "Invalid CompId: $1"
  [[ "$1" != "GpuProbe" ]] || die "GpuProbe is a tool composition, not a video"
  [[ -f "src/compositions/$1/config.ts" ]] || die "src/compositions/$1 does not exist"
  grep -q "from './$1/index'" src/compositions/registry.ts || die "$1 is not registered in src/compositions/registry.ts"
}

# Rebuild forced or stale timelines; never export a draft with sync warnings.
ensure_built() {
  local comp="$1" force="$2"
  if [[ "$force" -eq 1 ]]; then
    npm run --silent build:comp -- --comp="$comp" --strict
  elif ! npx tsx scripts/check-fresh.ts --comp="$comp"; then
    echo "Rebuilding $comp so the render never uses a stale timeline..."
    npm run --silent build:comp -- --comp="$comp" --strict
  fi
  npx tsx scripts/check-fresh.ts --comp="$comp" >/dev/null || die "$comp is still stale after rebuilding"
  node -e 'const {warnings} = require(process.argv[1]); if (warnings?.length) { console.error(warnings.join("\n")); process.exit(1); }' \
    "./src/compositions/$comp/timeline.json" || die "$comp has timeline warnings. Resolve them with a strict build before rendering."
}

timeline_field() { node -e "process.stdout.write(String(require('./src/compositions/$1/timeline.json').$2))"; }

# Renders frames in separate Remotion processes of CHUNK frames each. Chromium's ANGLE backends
# leak GPU memory over long renders (see remotion.dev/docs/gl-options), so each chunk starts a
# fresh browser. Remotion zero-pads [frame] to a width that depends on the rendered range, so
# each chunk renders into its own folder and is then renamed to absolute frame_NNNNNN.jpeg.
# Chunks are resumable: a chunk whose frames all exist is skipped.
#   render_frames <bundleDir> <comp> <res> <gl> <chromeMode> <chunk> <framesDir> <totalFrames> [concurrency]
render_frames() {
  local bundle="$1" comp="$2" res="$3" gl="$4" chrome_mode="$5" chunk="$6" dir="$7" total="$8" conc="${9:-}"
  local conc_args=(); [[ -n "$conc" ]] && conc_args=(--concurrency="$conc")
  mkdir -p "$dir"
  local start end tmp f n
  for (( start = 0; start < total; start += chunk )); do
    end=$(( start + chunk - 1 )); (( end >= total )) && end=$(( total - 1 ))
    if [[ $(frames_present "$dir" "$start" "$end") -eq $(( end - start + 1 )) ]]; then
      echo "Frames $start-$end already rendered, skipping"
      continue
    fi
    echo "Rendering frames $start-$end of $(( total - 1 ))"
    # No dot in the name: Remotion rejects sequence folders that look like they have an extension.
    tmp="$dir/chunk_$start"
    mkdir -p "$tmp"
    find "$tmp" -mindepth 1 -delete
    npx remotion render "$bundle" "$comp" "$tmp" \
      --sequence --image-format=jpeg --jpeg-quality=95 \
      --image-sequence-pattern='frame_[frame].[ext]' \
      --frames="$start-$end" --props="{\"res\":\"$res\"}" \
      --chrome-mode="$chrome_mode" --gl="$gl" \
      --timeout=120000 --log=warn "${conc_args[@]}"
    for f in "$tmp"/frame_*.jpeg; do
      n="${f##*/frame_}"; n="${n%.jpeg}"
      mv "$f" "$dir/$(frame_name $(( 10#$n )))"
    done
    rmdir "$tmp" 2>/dev/null || die "Unexpected files left in $tmp"
    [[ $(frames_present "$dir" "$start" "$end") -eq $(( end - start + 1 )) ]] || die "Chunk $start-$end is missing frames"
  done
  # A --seconds run may reuse a directory that already holds later frames; only 0..total-1 matter.
  local count; count=$(frames_present "$dir" 0 $(( total - 1 )))
  [[ "$count" -eq "$total" ]] || die "Expected frames 0-$(( total - 1 )) in $dir, found $count"
}

frame_name() { printf 'frame_%06d.jpeg' "$1"; }
frames_present() {
  local dir="$1" start="$2" end="$3" n=0 i
  for (( i = start; i <= end; i++ )); do [[ -s "$dir/$(frame_name "$i")" ]] && n=$(( n + 1 )); done
  echo "$n"
}

# Deletes a previous frame set only when it was rendered for different inputs, so an interrupted
# render resumes but a changed timeline, resolution or GL backend never mixes old frames in.
prepare_frames_dir() {
  local dir="$1" stamp="$2"
  if [[ -f "$dir/.stamp" && "$(cat "$dir/.stamp")" == "$stamp" ]]; then
    echo "Resuming frames in $dir"
  elif [[ -d "$dir" ]]; then
    echo "Inputs changed; clearing old frames in $dir"
    find "$dir" -mindepth 1 -delete
  fi
  mkdir -p "$dir"
  printf '%s' "$stamp" > "$dir/.stamp"
}

# Encodes with NVENC (h264_nvenc / hevc_nvenc) or libx264 and muxes the Tone.Offline WAV.
# With [frames], encodes only frames 0..frames-1 and trims the audio to the same length.
#   mux_video <ffmpeg> <framesDir> <wav> <encoder> <res> <output> [frames]
mux_video() {
  local ffmpeg="$1" dir="$2" wav="$3" encoder="$4" res="$5" out="$6" limit="${7:-}" cq maxrate bufsize
  local trim=()
  [[ -n "$limit" ]] && trim=(-frames:v "$limit" -t "$(awk -v n="$limit" 'BEGIN {printf "%.6f", n / 60}')")
  case "$res" in
    1080p) cq=18; maxrate=40M; bufsize=80M ;;
    2k)    cq=17; maxrate=80M; bufsize=160M ;;
    preview) cq=20; maxrate=4M; bufsize=8M ;;
    *) die "Unknown resolution $res" ;;
  esac
  local venc=()
  case "$encoder" in
    h264_nvenc) venc=(-c:v h264_nvenc -preset p7 -tune hq -rc vbr -cq "$cq" -b:v 0 -maxrate "$maxrate" -bufsize "$bufsize" -profile:v high -bf 3) ;;
    hevc_nvenc) venc=(-c:v hevc_nvenc -preset p7 -tune hq -rc vbr -cq "$cq" -b:v 0 -maxrate "$maxrate" -bufsize "$bufsize" -profile:v main -tag:v hvc1 -bf 3) ;;
    libx264)    venc=(-c:v libx264 -preset medium -crf "$cq" -maxrate "$maxrate" -bufsize "$bufsize" -profile:v high) ;;
    *) die "Unsupported encoder $encoder" ;;
  esac
  "$ffmpeg" -y -hide_banner -loglevel warning -stats \
    -framerate 60 -start_number 0 -i "$dir/frame_%06d.jpeg" \
    -i "$wav" -map 0:v:0 -map 1:a:0 \
    "${venc[@]}" -pix_fmt yuv420p -g 120 -r 60 \
    -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
    -c:a aac -b:a 320k -ar 48000 \
    "${trim[@]}" -movflags +faststart "$out"
}

# Fails unless the MP4 has the exact frame count, resolution and 60 fps, and its audio and video
# durations agree within one frame plus AAC padding. Prints key=value facts for the render report.
verify_output() {
  local file="$1" ffprobe="$2" frames="$3" width="$4" height="$5"
  local vinfo vframes vw vh vrate vdur adur
  vinfo=$("$ffprobe" -v error -select_streams v:0 -count_packets \
    -show_entries stream=nb_read_packets,width,height,r_frame_rate,duration -of default=nw=1 "$file")
  vframes=$(sed -n 's/^nb_read_packets=//p' <<<"$vinfo")
  vw=$(sed -n 's/^width=//p' <<<"$vinfo"); vh=$(sed -n 's/^height=//p' <<<"$vinfo")
  vrate=$(sed -n 's/^r_frame_rate=//p' <<<"$vinfo"); vdur=$(sed -n 's/^duration=//p' <<<"$vinfo")
  adur=$("$ffprobe" -v error -select_streams a:0 -show_entries stream=duration -of default=nw=1:nk=1 "$file")
  [[ "$vframes" -eq "$frames" ]] || die "Output has $vframes video frames, expected $frames"
  [[ "$vw" -eq "$width" && "$vh" -eq "$height" ]] || die "Output is ${vw}x${vh}, expected ${width}x${height}"
  [[ "$vrate" == "60/1" ]] || die "Output frame rate is $vrate, expected 60/1"
  [[ -n "$adur" ]] || die "Output has no audio stream"
  node -e "if (Math.abs($vdur - $adur) > 1 / 60 + 0.025) process.exit(1)" \
    || die "Audio (${adur}s) and video (${vdur}s) durations differ by more than one frame"
  echo "video_frames=$vframes"
  echo "video_duration=$vdur"
  echo "audio_duration=$adur"
  echo "resolution=${vw}x${vh}"
  echo "fps=$vrate"
}
