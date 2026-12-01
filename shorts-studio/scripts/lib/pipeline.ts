import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import puppeteer from 'puppeteer';
import {detectStalls, generateLevel, simParamsFrom, validateHits} from '../../src/engine/level';
import {computeCamera, simulate} from '../../src/engine/physics';
import {noteToMidi} from '../../src/engine/music';
import type {CompConfig, Obstacle, Timeline} from '../../src/engine/types';
import type {AudioPayload} from '../../src/audio/offline-render';

export const STUDIO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const COMP_ID_PATTERN = /^[A-Za-z][A-Za-z0-9-]{0,63}$/;

export function parseArgs(argv = process.argv.slice(2)): Record<string, string> {
  const out: Record<string, string> = {};
  for (const arg of argv) {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(arg);
    if (m) out[m[1]] = m[2] ?? 'true';
  }
  return out;
}

export function requireCompId(args: Record<string, string>): string {
  const id = args.comp;
  if (!id || !COMP_ID_PATTERN.test(id)) {
    console.error('Usage: --comp=<CompId>   (letters, digits, dashes; must start with a letter)');
    process.exit(1);
  }
  return id;
}

export const compDir = (id: string) => path.join(STUDIO_ROOT, 'src', 'compositions', id);
export const timelinePath = (id: string) => path.join(compDir(id), 'timeline.json');

export const importedCuesPath = (id: string) => path.join(compDir(id), 'music.cues.json');

export async function loadConfig(id: string, useImportedCues = true): Promise<CompConfig> {
  const file = path.join(compDir(id), 'config.ts');
  if (!existsSync(file)) throw new Error(`No composition folder for "${id}" (${file}). Create it with: npm run new -- --comp=${id}`);
  const mod = (await import(pathToFileURL(file).href)) as {config: CompConfig};
  if (mod.config.id !== id) throw new Error(`config.id is "${mod.config.id}" but folder is "${id}"`);
  const imported = importedCuesPath(id);
  const cues: CompConfig['cues'] = useImportedCues && existsSync(imported) ? JSON.parse(readFileSync(imported, 'utf8')) : mod.config.cues;
  if (!Array.isArray(cues) || cues.some((c, i) => !c || !['rod', 'slide'].includes(c.kind) || typeof c.note !== 'string' ||
    !Number.isFinite(c.time) || c.time < 0 || (i > 0 && c.time <= cues[i - 1].time))) {
    throw new Error('Expected cues with strictly increasing nonnegative times, piano notes and rod/slide kinds.');
  }
  for (const cue of cues) noteToMidi(cue.note);
  return {...mod.config, cues};
}

/**
 * Fingerprint of everything that determines a timeline and its WAV: the composition's config plus
 * every engine and audio-synth source file. Artifacts whose hash differs from this are stale.
 */
export function sourceHash(id: string): string {
  const h = createHash('sha256');
  const add = (file: string) => {
    h.update(path.relative(STUDIO_ROOT, file).split(path.sep).join('/'));
    h.update(readFileSync(file));
  };
  add(path.join(compDir(id), 'config.ts'));
  add(fileURLToPath(import.meta.url));
  add(path.join(STUDIO_ROOT, 'package-lock.json'));
  if (existsSync(importedCuesPath(id))) add(importedCuesPath(id));
  for (const sub of ['src/engine', 'src/audio', 'src/scene', 'public/samples/piano']) {
    const dir = path.join(STUDIO_ROOT, sub);
    for (const f of readdirSync(dir).filter((n) => /\.(tsx?|mp3)$/.test(n)).sort()) add(path.join(dir, f));
  }
  return h.digest('hex').slice(0, 16);
}

export function readTimeline(id: string): Timeline {
  return JSON.parse(readFileSync(timelinePath(id), 'utf8')) as Timeline;
}

/** Why a composition's built artifacts cannot be rendered as-is, or null when they are fresh. */
export function staleReason(id: string): string | null {
  const t = readTimeline(id);
  if (!t.frames.length) return 'timeline.json is empty (never built)';
  if (t.sourceHash !== sourceHash(id)) return 'config.ts or engine sources changed since the last build';
  if (!t.audioFile) return 'audio was never rendered for this timeline';
  if (!existsSync(path.join(STUDIO_ROOT, 'public', t.audioFile))) return `public/${t.audioFile} is missing`;
  return null;
}

const r4 = (n: number) => Math.round(n * 1e4) / 1e4;

function roundObstacle(o: Obstacle): Obstacle {
  if (o.kind === 'rod') return {...o, a: {x: r4(o.a.x), y: r4(o.a.y)}, b: {x: r4(o.b.x), y: r4(o.b.y)}};
  return {...o, points: o.points.map((p) => ({x: r4(p.x), y: r4(p.y)}))};
}

export async function simulateComp(id: string): Promise<Timeline> {
  const config = await loadConfig(id);
  const started = Date.now();
  const level = generateLevel(config);
  const {obstacles, warnings} = level;
  const params = simParamsFrom(config);
  const sim = simulate(params, obstacles, config.durationSec);
  const validation = validateHits(sim, config, level);
  const durationInFrames = Math.round(config.durationSec * config.fps);
  const camera = computeCamera(sim.frames, config.fps);

  const timeline: Timeline = {
    version: 2,
    compId: id,
    fps: config.fps,
    durationInFrames,
    ballRadius: params.ballRadius,
    shaftWidth: params.shaftWidth,
    obstacles: obstacles.map(roundObstacle),
    frames: sim.frames.slice(0, durationInFrames).map((f, i) => [r4(f[0]), r4(f[1]), r4(f[4]), r4(camera[i])]),
    hits: sim.hits
      .filter((h) => h.frame < durationInFrames)
      .map((h) => ({...h, time: r4(h.time), strength: r4(h.strength)})),
    glides: sim.glides.map((g) => ({
      ...g,
      startTime: r4(g.startTime),
      endTime: r4(g.endTime),
      samples: g.samples.map(([t, s]) => [r4(t), r4(s)] as [number, number]),
    })),
    warnings: [...warnings, ...validation, ...detectStalls(sim.frames, config.fps)],
    audioFile: null,
    sourceHash: sourceHash(id),
    stats: {cuesTotal: config.cues.length, cuesPlaced: obstacles.length, validationWarnings: validation.length},
  };
  writeFileSync(timelinePath(id), JSON.stringify(timeline));

  const count = (k: Obstacle['kind']) => obstacles.filter((o) => o.kind === k).length;
  console.log(`[simulate] ${id}: ${obstacles.length}/${config.cues.length} cues placed ` +
    `(${count('rod')} rods, ${count('slide')} slides), ` +
    `${timeline.hits.filter((h) => h.kind !== 'wall').length} musical hits, ${timeline.glides.length} glides, ` +
    `${durationInFrames} frames in ${Date.now() - started}ms`);
  timeline.warnings.forEach((w) => console.warn(`[simulate] warning: ${w}`));
  return timeline;
}

export async function renderAudio(id: string): Promise<string> {
  const config = await loadConfig(id);
  const timeline = readTimeline(id);
  if (!timeline.frames.length) throw new Error(`Timeline for "${id}" is empty. Run: npm run simulate -- --comp=${id}`);

  const bundled = await build({
    entryPoints: [path.join(STUDIO_ROOT, 'src/audio/offline-render.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    logLevel: 'warning',
  });

  const payload: AudioPayload = {
    durationSec: timeline.durationInFrames / timeline.fps,
    sampleRate: 48000,
    hits: timeline.hits.filter((h) => h.kind !== 'wall'),
    mix: config.audio,
  };

  // Tone's Freeverb uses AudioWorklets, which require a secure context: serve from localhost.
  const script = bundled.outputFiles[0].text;
  const server = createServer((req, res) => {
    const sample = /^\/samples\/piano\/([AC][0-8]\.mp3)$/.exec(req.url ?? '');
    if (sample) {
      const file = path.join(STUDIO_ROOT, 'public/samples/piano', sample[1]);
      if (!existsSync(file)) res.writeHead(404).end('Missing bundled piano sample');
      else res.writeHead(200, {'content-type': 'audio/mpeg'}).end(readFileSync(file));
      return;
    }
    if (req.url === '/render.js') {
      res.writeHead(200, {'content-type': 'text/javascript'}).end(script);
      return;
    }
    res.writeHead(200, {'content-type': 'text/html'}).end('<!doctype html><script src="/render.js"></script>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const {port} = server.address() as AddressInfo;

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const page = await browser.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    await page.goto(`http://localhost:${port}/`, {waitUntil: 'load'});
    if (pageErrors.length) throw new Error(`Audio page failed:\n${pageErrors.join('\n')}`);
    const base64 = await page.evaluate((p) => window.renderShortsAudio(p), payload);
    if (pageErrors.length) throw new Error(`Audio render failed:\n${pageErrors.join('\n')}`);
    const relative = `audio/${id}.wav`;
    const outFile = path.join(STUDIO_ROOT, 'public', relative);
    mkdirSync(path.dirname(outFile), {recursive: true});
    writeFileSync(outFile, Buffer.from(base64, 'base64'));
    timeline.audioFile = relative;
    writeFileSync(timelinePath(id), JSON.stringify(timeline));
    console.log(`[audio] ${id}: wrote public/${relative} (${payload.hits.length} piano hits, ${payload.durationSec.toFixed(2)}s @ 48kHz)`);
    return outFile;
  } finally {
    await browser.close();
    server.close();
  }
}
