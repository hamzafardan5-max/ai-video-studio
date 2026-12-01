#!/usr/bin/env bash
# One-time GitHub Codespaces setup: Chromium system libs, npm deps (from package-lock.json),
# Remotion headless shell, and Puppeteer Chrome (used by Tone.Offline audio rendering).
# Never touches git.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
SUDO=""; [[ $EUID -ne 0 ]] && SUDO="sudo"

node -v | grep -Eq '^v(2[0-9]|[3-9][0-9])\.' || { echo "Node 20+ required (22 recommended); found $(node -v 2>/dev/null || echo none)"; exit 1; }

export DEBIAN_FRONTEND=noninteractive
$SUDO apt-get update -qq
ASOUND=libasound2; apt-cache show libasound2t64 >/dev/null 2>&1 && ASOUND=libasound2t64
$SUDO apt-get install -y -qq --no-install-recommends \
  libnss3 libdbus-1-3 libatk1.0-0 "$ASOUND" libxrandr2 libxkbcommon-dev libxfixes3 \
  libxcomposite1 libxdamage1 libcups2 libgbm-dev libpangocairo-1.0-0 libatk-bridge2.0-0 \
  fonts-liberation >/dev/null

if [[ -f package-lock.json ]]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi
npx remotion browser ensure
# Puppeteer normally downloads Chrome in postinstall; this is a no-op when it already exists
# and repairs installs made with PUPPETEER_SKIP_DOWNLOAD.
npx puppeteer browsers install chrome >/dev/null

echo "Ready."
echo "  Build:   npm run build:comp -- --comp=Test"
echo "  Preview: npm run studio   (open the forwarded port 3000)"
echo "  CPU MP4: npm run render:local -- --comp=Test   (slow; the GPU path is colab/render_t4.ipynb)"
