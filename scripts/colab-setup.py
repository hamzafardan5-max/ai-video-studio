# Google Colab notebook cell template. Set Runtime > Change runtime type > T4 GPU first.
# Upload/extract your project into /content/project, then run these cells in order.

# Cell 1 — install system tools and project dependencies.
from pathlib import Path
import os
import subprocess

PROJECT_DIR = Path('/content/project')  # Change to the extracted project path.
assert (PROJECT_DIR / 'package.json').exists(), f'No package.json found in {PROJECT_DIR}'

subprocess.run(['apt-get', 'update', '-qq'], check=True)
subprocess.run(['apt-get', 'install', '-y', 'ffmpeg'], check=True)
subprocess.run(['npm', 'install'], cwd=PROJECT_DIR, check=True)

# Puppeteer normally downloads Chromium during npm install. If browser download was
# skipped, install the browser with the Puppeteer CLI supported by the repo version.
if not (PROJECT_DIR / 'node_modules' / 'puppeteer').exists():
    subprocess.run(['npm', 'install', '--no-save', 'puppeteer'], cwd=PROJECT_DIR, check=True)

# Cell 2 — quick GPU/runtime diagnostics. A GPU runtime does not guarantee that this
# Chromium build can create a hardware WebGL context; render.js checks WebGL itself.
print(subprocess.run(['nvidia-smi'], check=False, text=True, capture_output=True).stdout)
print(subprocess.run(['ffmpeg', '-version'], check=True, text=True, capture_output=True).stdout.splitlines()[0])

# Cell 3 — render. Choose '1080p' or '2k'; optional --frames=120 for a short smoke test.
resolution = '1080p'  # or '2k'
composition = 'BallAnimation1'
assert resolution in {'1080p', '2k'}
os.chdir(PROJECT_DIR)
subprocess.run(['node', 'scripts/render.js', f'--res={resolution}', f'--comp={composition}'], cwd=PROJECT_DIR, check=True)

# Cell 4 — download the finished MP4.
from google.colab import files
files.download(str(PROJECT_DIR / 'output' / f'{composition}_{resolution}.mp4'))