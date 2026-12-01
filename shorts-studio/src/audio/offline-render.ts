/**
 * Browser-only entry. scripts/render-audio.ts bundles this with esbuild and runs it in headless
 * Chromium, because Tone.Offline needs a real Web Audio OfflineAudioContext.
 * Every note is scheduled at the exact physics hit time, so audio and video are sample-synced.
 */
import * as Tone from 'tone';
import type {AudioMix, Hit} from '../engine/types';

export type AudioPayload = {
  durationSec: number;
  sampleRate: number;
  hits: Hit[];
  mix: AudioMix;
};

declare global {
  interface Window {
    renderShortsAudio: (payload: AudioPayload) => Promise<string>;
  }
}

const velocityFor = (strength: number) => Math.min(1, Math.max(0.3, strength / 18));

function encodeWavBase64(buffer: AudioBuffer): string {
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  const bytes = new ArrayBuffer(44 + length * channels * 2);
  const view = new DataView(bytes);
  const writeStr = (offset: number, s: string) => [...s].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + length * channels * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, length * channels * 2, true);
  const data = Array.from({length: channels}, (_, c) => buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < channels; c++) {
      const v = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(offset, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      offset += 2;
    }
  }
  const u8 = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < u8.length; i += 0x8000) binary += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(binary);
}

const SAMPLE_NOTES = ['A0', 'C1', 'A1', 'C2', 'A2', 'C3', 'A3', 'C4', 'A4', 'C5', 'A5', 'C6', 'A6', 'C7', 'A7', 'C8'];

window.renderShortsAudio = async ({durationSec, sampleRate, hits, mix}) => {
  const urls = Object.fromEntries(await Promise.all(SAMPLE_NOTES.map(async (note) => [
    note, await Tone.ToneAudioBuffer.load(`/samples/piano/${note}.mp3`),
  ] as const)));
  const rendered = await Tone.Offline(() => {
    const master = new Tone.Limiter(mix.masterLimiterDb).toDestination();
    const verb = new Tone.Freeverb({roomSize: 0.7, dampening: 3500, wet: mix.reverbWet}).connect(master);
    const piano = new Tone.Sampler({urls, release: 2, volume: mix.pianoVolumeDb}).connect(verb);
    for (const hit of hits) {
      if (hit.kind !== 'wall' && hit.note) piano.triggerAttackRelease(hit.note, 0.35, hit.time, velocityFor(hit.strength));
    }
  }, durationSec, 2, sampleRate);

  const audioBuffer = rendered.get();
  if (!audioBuffer) throw new Error('Tone.Offline produced no buffer');
  return encodeWavBase64(audioBuffer);
};
