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
  visual: {
    theme: 'original',
    ballStyle: 'glass', ballShape: 'sphere',
    colors: {
      background: '#050918', wall: '#101a36', wallAccent: '#226b98',
      rod: '#80f7ff', rodGlow: '#00d9ff',
      slide: '#ff5ecb', slideGlow: '#ff249c', ballTint: '#ffd47d',
    },
  },
  audio: {pianoVolumeDb: -6, reverbWet: 0.28, masterLimiterDb: -1},
  cues: buildCues({
    bpm: 100, startBeat: 2, stepBeats: 1,
    pattern: [
      'C5', '.', 'E5', '.', 'G5', '.', 'E5', '.', 'C5/+7', '.', '.',
      'A4', '.', 'C5', '.', 'E5', '.', 'G5/-5', '.', '.',
      'F4', '.', 'A4', '.', 'C5', '.', 'E5', '.', 'G5', '.', 'C6',
    ],
  }),
};
