// Searches seeds for one composition and ranks them by how cleanly the cue pattern is realized.
//   npm run seeds -- --comp=<CompId> [--count=40] [--start=1] [--apply]
// --apply writes the best seed into that composition's own config.ts (never any other folder).
import {readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {detectStalls, generateLevel, simParamsFrom, validateHits} from '../src/engine/level';
import {simulate} from '../src/engine/physics';
import {compDir, loadConfig, parseArgs, requireCompId} from './lib/pipeline';

const args = parseArgs();
const id = requireCompId(args);
const count = Math.max(1, Number(args.count ?? 40));
const start = Math.max(0, Number(args.start ?? 1));
const config = await loadConfig(id);
const playable = config.cues.filter((c) => c.time <= config.durationSec - 0.3).length;

type Row = {seed: number; placed: number; problems: number; slides: number};
const rows: Row[] = [];
const began = Date.now();
for (let i = 0; i < count; i++) {
  const seed = start + i;
  const cfg = {...config, seed};
  const level = generateLevel(cfg);
  const sim = simulate(simParamsFrom(cfg), level.obstacles, cfg.durationSec);
  const problems = validateHits(sim, cfg, level).length + detectStalls(sim.frames, cfg.fps).length;
  rows.push({seed, placed: level.obstacles.length, problems, slides: level.obstacles.filter((o) => o.kind === 'slide').length});
}
rows.sort((a, b) => b.placed - a.placed || a.problems - b.problems || a.seed - b.seed);

console.log(`[seeds] ${id}: ${count} seeds in ${((Date.now() - began) / 1000).toFixed(1)}s (current seed ${config.seed})`);
for (const r of rows.slice(0, 8)) {
  const flag = r.placed === playable && r.problems === 0 ? 'clean' : '';
  console.log(`  seed ${String(r.seed).padStart(7)}  cues ${r.placed}/${playable}  problems ${r.problems}  slides ${r.slides}  ${flag}`);
}

const best = rows[0];
if (args.apply === 'true') {
  const file = path.join(compDir(id), 'config.ts');
  const source = readFileSync(file, 'utf8');
  if (!/seed:\s*\d+/.test(source)) throw new Error(`Could not find "seed: <number>" in ${file}`);
  writeFileSync(file, source.replace(/seed:\s*\d+/, `seed: ${best.seed}`));
  console.log(`[seeds] Wrote seed ${best.seed} to src/compositions/${id}/config.ts. Rebuild: npm run build:comp -- --comp=${id}`);
} else {
  console.log(`[seeds] Best: ${best.seed}. Apply with --apply, or set seed in src/compositions/${id}/config.ts.`);
}
