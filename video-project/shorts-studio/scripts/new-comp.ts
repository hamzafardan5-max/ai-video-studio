import {copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {COMP_ID_PATTERN, STUDIO_ROOT, compDir, parseArgs, requireCompId} from './lib/pipeline';

const args = parseArgs();
const id = requireCompId(args);
const from = args.from ?? 'Test';
const seed = args.seed ? Number(args.seed) : Math.floor(Math.abs(hash(id)) % 1_000_000);

if (id === 'GpuProbe') fail('"GpuProbe" is reserved.');
if (!COMP_ID_PATTERN.test(from)) fail(`Invalid --from "${from}"`);
const target = compDir(id);
const source = compDir(from);
if (existsSync(target)) fail(`src/compositions/${id} already exists. Refusing to overwrite an existing video - pick a new CompId.`);
// Case-insensitive filesystems (macOS, Windows) would make "test" overwrite "Test".
const clash = readdirSync(path.dirname(target)).find((name) => name.toLowerCase() === id.toLowerCase());
if (clash) fail(`"${id}" differs from existing composition "${clash}" only by case. Pick a distinct CompId.`);
if (!existsSync(path.join(source, 'config.ts'))) fail(`Template composition "${from}" not found.`);
if (!Number.isInteger(seed)) fail('--seed must be an integer');

mkdirSync(target, {recursive: true});
const config = readFileSync(path.join(source, 'config.ts'), 'utf8')
  .replace(/id:\s*'[^']*'/, `id: '${id}'`)
  .replace(/title:\s*'[^']*'/, `title: '${id}'`)
  .replace(/seed:\s*\d+/, `seed: ${seed}`);
writeFileSync(path.join(target, 'config.ts'), config);
copyFileSync(path.join(source, 'index.tsx'), path.join(target, 'index.tsx'));
writeFileSync(
  path.join(target, 'timeline.json'),
  JSON.stringify({version: 1, compId: id, fps: 60, durationInFrames: 0, ballRadius: 0.45, shaftWidth: 9, obstacles: [], frames: [], hits: [], glides: [], warnings: [], audioFile: null}, null, 2) + '\n',
);

const registryPath = path.join(STUDIO_ROOT, 'src/compositions/registry.ts');
const ident = `Comp_${id.replace(/-/g, '_')}`;
let registry = readFileSync(registryPath, 'utf8');
if (!registry.includes('// @registry-imports') || !registry.includes('// @registry-entries')) fail('registry.ts markers missing');
registry = registry
  .replace('// @registry-imports', `import * as ${ident} from './${id}/index';\n// @registry-imports`)
  .replace('  // @registry-entries', `  ${ident},\n  // @registry-entries`);
writeFileSync(registryPath, registry);

console.log(`[new] Created src/compositions/${id}/ (cloned config from ${from}, seed ${seed}) and registered it.`);
console.log(`[new] Next: edit src/compositions/${id}/config.ts, then npm run build:comp -- --comp=${id}`);

function hash(s: string) {
  let h = 0;
  for (const ch of s) h = (Math.imul(31, h) + ch.charCodeAt(0)) | 0;
  return h;
}

function fail(message: string): never {
  console.error(`[new] ${message}`);
  process.exit(1);
}
