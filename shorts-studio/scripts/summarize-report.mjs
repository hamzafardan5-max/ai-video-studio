#!/usr/bin/env node
// Prints a render report as a plain-text block ready to paste into CONTINUE-HERE.txt / SKILL.md.
//   npm run report                          # newest out/*.report.json
//   npm run report -- --file=out/Test_1080p_h264.report.json
// The GPU claim is derived only from the report: webgl.onGpu === true AND a verified NVENC encode.
import {existsSync, readFileSync, readdirSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv.slice(2).find((a) => a.startsWith('--file='));
let file = arg ? path.resolve(root, arg.slice('--file='.length)) : null;
if (!file) {
  const outDir = path.join(root, 'out');
  const reports = existsSync(outDir)
    ? readdirSync(outDir).filter((n) => n.endsWith('.report.json')).map((n) => path.join(outDir, n))
    : [];
  reports.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  file = reports[0];
}
if (!file || !existsSync(file)) {
  console.error('No report found. Pass --file=out/<name>.report.json');
  process.exit(1);
}

const r = JSON.parse(readFileSync(file, 'utf8'));
const v = (x) => (x === null || x === undefined || x === '' ? 'n/a' : x);
const gpuRender = r.webgl?.onGpu === true && r.encoder?.onGpu === true;
const lines = [
  `T4 RUN ${v(r.createdAt?.slice(0, 10))} - status ${r.status} (skill ${v(r.skillVersion)})`,
  `- Composition ${v(r.compId)} @ ${v(r.resolution)} ${v(r.codec)}${r.limitSeconds ? ` (first ${r.limitSeconds}s)` : ''}`,
  `- GPU: ${v(r.gpu?.name)}, driver ${v(r.gpu?.driver)}`,
  `- WebGL: backend ${v(r.webgl?.backend)}, renderer "${v(r.webgl?.renderer)}", onGpu=${v(r.webgl?.onGpu)}`,
];
for (const p of r.webgl?.probes ?? []) {
  lines.push(`    --gl=${p.gl}: ${p.error ? `failed (${p.error})` : `${p.onGpu ? 'GPU' : 'not GPU'} "${p.renderer}"`}`);
}
const tests = r.encoder?.tests ? Object.entries(r.encoder.tests).map(([k, ok]) => `${k} ${ok ? 'ok' : 'FAIL'}`).join(', ') : 'n/a';
lines.push(`- NVENC verified=${v(r.encoder?.onGpu)} (${tests}); ${v(r.encoder?.ffmpeg)}`);
if (r.frames) {
  lines.push(`- Frames ${r.frames} in ${v(r.timings?.framesSeconds)}s = ${v(r.timings?.renderFps)} fps; encode ${v(r.timings?.encodeSeconds)}s; total ${v(r.timings?.totalSeconds)}s`);
  lines.push(`- Peak GPU ${v(r.gpu?.peakUtilizationPercent)}%, NVENC ${v(r.gpu?.peakEncoderPercent)}%, VRAM ${v(r.gpu?.peakVramMiB)} MiB`);
}
if (r.verified) lines.push(`- Output verified: ${Object.entries(r.verified).map(([k, x]) => `${k}=${x}`).join(' ')}`);
if (r.failure) lines.push(`- FAILED at "${v(r.failure.step)}": ${v(r.failure.error)} (exit ${v(r.failure.exitCode)})`);
lines.push(
  r.status === 'ok'
    ? `- GPU-accelerated render: ${gpuRender ? 'YES (WebGL on NVIDIA + NVENC)' : 'NO - frames were CPU-rendered; only the encode used NVENC'}`
    : `- GPU-accelerated render: not claimed (status ${r.status})`,
);
console.log(lines.join('\n'));
