/**
 * Browser-only entry. scripts/render-audio.ts bundles this with esbuild and runs it in headless
 * Chromium, because Tone.Offline needs a real Web Audio OfflineAudioContext.
 * Every note is scheduled at the exact physics hit time, so audio and video are sample-synced.
 */
import * as Tone from 'tone';
import {midiToFreq} from '../engine/music';
import type {AudioMix, Glide, Hit} from '../engine/types';

export type AudioPayload = {
  durationSec: number;
  sampleRate: number;
  hits: Hit[];
  glides: Glide[];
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

window.renderShortsAudio = async ({durationSec, sampleRate, hits, glides, mix}) => {
  const rendered = await Tone.Offline(() => {
    const master = new Tone.Limiter(mix.masterLimiterDb).toDestination();
    const verb = new Tone.Freeverb({roomSize: 0.82, dampening: 3500, wet: mix.reverbWet}).connect(master);

    const melody = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 3,
      modulationIndex: 8,
      envelope: {attack: 0.002, decay: 0.5, sustain: 0.1, release: 1.4},
      modulationEnvelope: {attack: 0.002, decay: 0.3, sustain: 0, release: 0.4},
    }).connect(verb);
    melody.maxPolyphony = 32;
    melody.volume.value = mix.melodyVolumeDb;

    const drumBus = new Tone.Gain(Tone.dbToGain(mix.drumVolumeDb)).connect(master);
    const kick = new Tone.MembraneSynth({pitchDecay: 0.04, octaves: 6}).connect(drumBus);
    const bass = new Tone.MonoSynth({
      oscillator: {type: 'square'},
      filter: {Q: 2, type: 'lowpass'},
      envelope: {attack: 0.005, decay: 0.25, sustain: 0.2, release: 0.3},
    }).connect(drumBus);
    const snare = new Tone.NoiseSynth({noise: {type: 'white'}, envelope: {attack: 0.001, decay: 0.18, sustain: 0}}).connect(verb);
    snare.volume.value = mix.drumVolumeDb - 4;
    const clap = new Tone.NoiseSynth({noise: {type: 'pink'}, envelope: {attack: 0.003, decay: 0.12, sustain: 0}}).connect(verb);
    clap.volume.value = mix.drumVolumeDb - 2;
    const hat = new Tone.MetalSynth({envelope: {attack: 0.001, decay: 0.08, release: 0.02}, harmonicity: 5.1, resonance: 4000, octaves: 1.5}).connect(drumBus);
    hat.volume.value = -18;

    const glideSynth = new Tone.MonoSynth({
      oscillator: {type: 'sawtooth'},
      filter: {Q: 3, type: 'lowpass', rolloff: -24},
      filterEnvelope: {attack: 0.02, decay: 0.3, sustain: 0.6, baseFrequency: 600, octaves: 2.5},
      envelope: {attack: 0.02, decay: 0.1, sustain: 0.8, release: 0.35},
    }).connect(verb);
    glideSynth.volume.value = mix.glideVolumeDb;

    // Monophonic Tone instruments reject identical start times; nudge collisions by 1 ms.
    const lastStart = new Map<string, number>();
    const at = (key: string, t: number) => {
      const prev = lastStart.get(key) ?? -1;
      const time = t <= prev ? prev + 0.001 : t;
      lastStart.set(key, time);
      return time;
    };

    for (const hit of hits) {
      const vel = velocityFor(hit.strength);
      if (hit.kind === 'rod' && hit.note) melody.triggerAttackRelease(hit.note, 0.6, hit.time, vel);
      if (hit.kind !== 'peg' || !hit.drum) continue;
      const t = at(hit.drum, hit.time);
      if (hit.drum === 'kick') kick.triggerAttackRelease('C1', 0.3, t, vel);
      if (hit.drum === 'bass') bass.triggerAttackRelease('C2', 0.25, t, vel);
      if (hit.drum === 'snare') snare.triggerAttackRelease(0.18, t, vel);
      if (hit.drum === 'clap') clap.triggerAttackRelease(0.12, t, vel);
      if (hit.drum === 'hat') hat.triggerAttackRelease('C6', 0.08, t, vel * 0.6);
    }

    for (const g of glides) {
      const freqAt = (s: number) => midiToFreq(g.fromMidi + (g.toMidi - g.fromMidi) * s);
      const start = at('glide', g.startTime);
      const first = g.samples[0]?.[1] ?? 0;
      glideSynth.triggerAttack(freqAt(first), start, 0.8);
      glideSynth.frequency.setValueAtTime(freqAt(first), start);
      for (const [t, s] of g.samples) if (t > start) glideSynth.frequency.linearRampToValueAtTime(freqAt(s), t);
      glideSynth.triggerRelease(Math.max(start + 0.05, g.endTime));
    }
  }, durationSec, 2, sampleRate);

  const audioBuffer = rendered.get();
  if (!audioBuffer) throw new Error('Tone.Offline produced no buffer');
  return encodeWavBase64(audioBuffer);
};
