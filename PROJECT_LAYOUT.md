# Project Layout (Disciplined Structure)

```
ai-video-studio/
├── colab/                              # Google Colab notebooks (single-file, self-contained)
│   └── BallAnimation1_render.ipynb     # Open in Colab → Runtime=T4 → Run all cells
├── scripts/                            # Headless render pipeline (Node)
│   ├── render.js                       # Puppeteer + FFmpeg capture (--comp --res)
│   └── colab-setup.py                  # Legacy Python cell template (kept for reference)
├── src/
│   ├── engine/                         # Shared deterministic engine (composition-agnostic)
│   │   ├── prng.ts                     # Seeded Mulberry32 PRNG
│   │   ├── config.ts                   # All presets, constants, types, color palette
│   │   ├── materials.ts                # Procedural Canvas textures + PBR materials
│   │   ├── physics.ts                  # Deterministic trajectory + collision/events
│   │   ├── audio.ts                    # Tone.js live preview + offline WAV (48 kHz stereo)
│   │   ├── scene.ts                    # Three.js scene, camera, CubeCamera, bloom, fog
│   │   └── exporter.ts                 # window.initRenderMode/stepFrame/renderOfflineAudio
│   ├── compositions/                   # Isolated compositions (one folder per ID)
│   │   └── BallAnimation1/
│   │       └── index.ts                # Metadata, theme, visual/audio/camera overrides
│   └── main.ts                         # Vite entry: preview UI, live playback, composition loader
├── index.html                          # Preview page (9:16 canvas + overlay UI)
├── package.json                        # npm scripts: dev, build, render:1080p, render:2k
├── vite.config.ts                      # Vite config (ESM, preview server)
├── tsconfig.json                       # TypeScript config (bundler moduleResolution)
├── .gitignore                          # Excludes: node_modules, dist, output, renders
└── PROJECT_LAYOUT.md                   # This file
```

## Key Principles

| Rule | Why |
|------|-----|
| **One repo, one npm project** | No monorepo, no workspaces — everything runs from root |
| **Engine is composition-agnostic** | `src/engine/` has zero knowledge of BallAnimation1 |
| **Compositions are isolated** | `src/compositions/<ID>/` — drop in a new folder, register in `main.ts` |
| **Colab = single notebook** | `colab/BallAnimation1_render.ipynb` clones from GitHub, no uploads |
| **Outputs are git-ignored** | `output/`, `renders/`, `dist/` never committed |

## Running Locally

```bash
# Preview UI (auto-loads BallAnimation1 via ?comp=BallAnimation1)
npm run dev

# Headless renders (output/ added to .gitignore)
npm run render:1080p   # → output/BallAnimation1_1080p.mp4
npm run render:2k      # → output/BallAnimation1_2k.mp4
```

## Adding a New Composition

1. `mkdir src/compositions/MyComposition`
2. Create `src/compositions/MyComposition/index.ts` exporting metadata + overrides
3. Register in `src/main.ts` → `compositions.set('MyComposition', { ... })`
4. Test: `npm run dev` → dropdown shows it
5. Render: `node scripts/render.js --comp=MyComposition --res=1080p`

## Colab Workflow (No Manual Upload)

1. Open `colab/BallAnimation1_render.ipynb` in Colab
2. Runtime → Change runtime type → **T4 GPU**
3. Run all cells (clones repo, installs deps, renders, downloads MP4)