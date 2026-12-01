#!/usr/bin/env node
// Writes the JSON render report for scripts/render-t4.sh from REPORT_* environment variables.
// Called on every exit path (status ok | probe-only | failed) so the first real T4 run always
// leaves a machine-readable record, even when it stops at the GPU or NVENC checks.
//   REPORT_FILE=out/x.report.json REPORT_STATUS=ok ... node scripts/lib/write-report.mjs
import {existsSync, readFileSync, writeFileSync} from 'node:fs';

const env = process.env;
const str = (k) => (env[k] ? env[k] : null);
const num = (k) => (env[k] && Number.isFinite(+env[k]) ? +env[k] : null);
const bool = (k) => (env[k] === 'true' ? true : env[k] === 'false' ? false : null);
const json = (file) => {
  if (!file || !existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
const facts = (raw) =>
  raw ? Object.fromEntries(raw.split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : null;
const encoderTests = (raw) =>
  raw ? Object.fromEntries(raw.split(',').filter(Boolean).map((p) => p.split('=')).map(([k, v]) => [k, v === 'ok'])) : null;

const frames = num('REPORT_FRAMES');
const framesSeconds = num('REPORT_FRAMES_SECONDS');

const report = {
  status: env.REPORT_STATUS,
  skillVersion: str('REPORT_SKILL_VERSION'),
  createdAt: new Date().toISOString(),
  compId: str('REPORT_COMP'),
  resolution: str('REPORT_RES'),
  codec: str('REPORT_CODEC'),
  limitSeconds: num('REPORT_LIMIT_SECS'),
  output: str('REPORT_OUTPUT'),
  failure: env.REPORT_STATUS === 'failed'
    ? {step: str('REPORT_FAILED_STEP'), error: str('REPORT_ERROR'), exitCode: num('REPORT_EXIT_CODE')}
    : null,
  gpu: {
    name: str('REPORT_GPU_NAME'),
    driver: str('REPORT_DRIVER'),
    peakUtilizationPercent: num('REPORT_PEAK_GPU'),
    peakEncoderPercent: num('REPORT_PEAK_ENC'),
    peakVramMiB: num('REPORT_PEAK_VRAM'),
  },
  webgl: {
    backend: str('REPORT_GL_BACKEND'),
    renderer: str('REPORT_GL_RENDERER'),
    onGpu: bool('REPORT_WEBGL_ON_GPU'),
    probes: json(env.REPORT_PROBES_FILE),
  },
  encoder: {
    name: str('REPORT_ENCODER'),
    ffmpeg: str('REPORT_FFMPEG_VERSION'),
    ffmpegPath: str('REPORT_FFMPEG_PATH'),
    // Only true once a real NVENC test encode with the production flags succeeded.
    onGpu: bool('REPORT_NVENC_VERIFIED'),
    tests: encoderTests(env.REPORT_ENCODER_TESTS),
  },
  frames,
  timings: {
    framesSeconds,
    encodeSeconds: num('REPORT_ENCODE_SECONDS'),
    totalSeconds: num('REPORT_TOTAL_SECONDS'),
    renderFps: frames && framesSeconds ? +(frames / Math.max(1, framesSeconds)).toFixed(2) : null,
  },
  verified: facts(env.REPORT_VERIFY),
  log: str('REPORT_LOG'),
};

writeFileSync(env.REPORT_FILE, JSON.stringify(report, null, 2) + '\n');
console.log(`Report (${report.status}): ${env.REPORT_FILE}`);
