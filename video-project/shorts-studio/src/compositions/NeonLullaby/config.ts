import {buildCues} from '../../engine/music';
import type {CompConfig} from '../../engine/types';

export const config: CompConfig = {
  id: 'NeonLullaby',
  title: 'Neon Lullaby',
  seed: 7,
  fps: 60,
  durationSec: 20,
  physics: {
    shaftWidth: 9,
    ballRadius: 0.45,
    gravity: 24,
    drag: 0.06,
    startX: 0.35,
    startVx: 0,
  },
  palette: {
    background: '#040714',
    wall: '#0a1630',
    wallAccent: '#22d3ee',
    rod: '#22d3ee',
    rodGlow: '#67e8f9',
    peg: '#ec4899',
    pegGlow: '#f472b6',
    slide: '#06b6d4',
    slideGlow: '#22d3ee',
    ballTint: '#ffc25c',
  },
  audio: {
    melodyVolumeDb: -6,
    drumVolumeDb: -9,
    glideVolumeDb: -11,
    reverbWet: 0.32,
    masterLimiterDb: -1,
  },
  cues: buildCues({
    bpm: 100,
    startBeat: 2,
    stepBeats: 0.75,
    pattern: [
      'C5', '.', 'E5', '.', 'G5', '.', 'kick', '.', 'E5', '.', 'snare', '.', 'C5/+7', '.', '.',
      'A4', 'hat', 'C5', 'hat', 'E5', 'kick', '.', 'snare', 'G5/-5', '.', '.',
      'F4', '.', 'A4', '.', 'C5', 'kick', 'E5', 'snare', 'G5', '.', 'clap', '.', 'C6', '.', '.',
    ],
  }),
};
