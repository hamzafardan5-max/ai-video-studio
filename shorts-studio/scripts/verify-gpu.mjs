#!/usr/bin/env node
// Bundles the studio once, then asks the *render* Chromium which WebGL renderer it uses for each
// --gl backend candidate. Exits 0 with the first backend whose renderer is the NVIDIA GPU.
//
//   node scripts/verify-gpu.mjs --gl-candidates=vulkan,angle-egl,egl,angle \
//     --chrome-mode=chrome-for-testing --bundle-out=out/bundle --write-gl=out/.gl-backend \
//     [--write-renderer=out/.gl-renderer] [--expect=nvidia|tesla|t4] [--serve-url=<existing bundle>]
//     [--write-probes=out/.gl-probes.json] [--probe-all]
// --write-probes records every candidate's renderer or error; --probe-all keeps probing after the
// first GPU match (used by render-t4.sh --probe-only to compare backends) and still picks the first.
// Exit 1 when no candidate reports a GPU renderer (software renderers never count).
import {mkdirSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {ensureBrowser, selectComposition} from '@remotion/renderer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, '').split('=');
    return [k, v.length ? v.join('=') : 'true'];
  }),
);

const chromeMode = args['chrome-mode'] ?? 'chrome-for-testing';
const candidates = (args['gl-candidates'] ?? 'vulkan,angle-egl,egl,angle').split(',').map((s) => s.trim()).filter(Boolean);
const bundleOut = args['bundle-out'] ? path.resolve(root, args['bundle-out']) : undefined;
const writeGl = args['write-gl'] ? path.resolve(root, args['write-gl']) : undefined;
const writeRenderer = args['write-renderer'] ? path.resolve(root, args['write-renderer']) : undefined;
const writeProbes = args['write-probes'] ? path.resolve(root, args['write-probes']) : undefined;
const probeAll = args['probe-all'] === 'true';
const gpuPattern = new RegExp(args['expect'] ?? 'nvidia|tesla|t4', 'i');
const softwarePattern = /swiftshader|llvmpipe|softpipe|software|mesa offscreen/i;

await ensureBrowser({chromeMode});

let serveUrl = args['serve-url'];
if (!serveUrl) {
  if (bundleOut) {
    rmSync(bundleOut, {recursive: true, force: true});
    mkdirSync(path.dirname(bundleOut), {recursive: true});
  }
  console.log('[gpu] Bundling studio...');
  serveUrl = await bundle({
    entryPoint: path.join(root, 'src/index.ts'),
    rootDir: root,
    publicDir: path.join(root, 'public'),
    outDir: bundleOut,
  });
  console.log(`[gpu] Bundle ready: ${serveUrl}`);
}

const probes = [];
const saveProbes = () => {
  if (writeProbes) writeFileSync(writeProbes, JSON.stringify(probes, null, 2) + '\n');
};

for (const gl of candidates) {
  try {
    const comp = await selectComposition({
      serveUrl,
      id: 'GpuProbe',
      inputProps: {},
      chromeMode,
      chromiumOptions: {gl},
      logLevel: 'error',
      timeoutInMilliseconds: 90000,
    });
    const {renderer, vendor, version} = comp.props;
    const onGpu = gpuPattern.test(`${renderer} ${vendor}`) && !softwarePattern.test(renderer);
    probes.push({gl, onGpu, renderer, vendor, version});
    console.log(`[gpu] --gl=${gl.padEnd(10)} ${onGpu ? 'GPU ✔' : 'not GPU ✘'}  renderer="${renderer}" vendor="${vendor}" ${version}`);
    if (onGpu && !probeAll) {
      if (writeGl) writeFileSync(writeGl, gl);
      if (writeRenderer) writeFileSync(writeRenderer, `${renderer} (${vendor})`);
      saveProbes();
      console.log(`[gpu] Using --gl=${gl} (chrome-mode=${chromeMode}).`);
      process.exit(0);
    }
  } catch (err) {
    const error = String(err?.message ?? err).split('\n')[0];
    probes.push({gl, onGpu: false, error});
    console.log(`[gpu] --gl=${gl.padEnd(10)} failed: ${error}`);
  }
}

saveProbes();
const first = probes.find((p) => p.onGpu);
if (first) {
  if (writeGl) writeFileSync(writeGl, first.gl);
  if (writeRenderer) writeFileSync(writeRenderer, `${first.renderer} (${first.vendor})`);
  console.log(`[gpu] Using --gl=${first.gl} (chrome-mode=${chromeMode}); probed all ${probes.length} candidates.`);
  process.exit(0);
}
console.error('[gpu] No candidate backend produced an NVIDIA WebGL renderer.');
process.exit(1);
