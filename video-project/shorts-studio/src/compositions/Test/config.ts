import {buildCues} from '../../engine/music';
import type {CompConfig} from '../../engine/types';

export const config: CompConfig = {
  id: 'Test',
  title: 'Crystal Drop - Test',
  seed: 1337,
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
    background: '#05070d',
    wall: '#1b2333',
    wallAccent: '#38bdf8',
    rod: '#c7d2fe',
    rodGlow: '#60a5fa',
    peg: '#f472b6',
    pegGlow: '#fb7185',
    slide: '#a3e635',
    slideGlow: '#bef264',
    ballTint: '#e0f2fe',
  },
  audio: {
    melodyVolumeDb: -8,
    drumVolumeDb: -5,
    glideVolumeDb: -13,
    reverbWet: 0.28,
    masterLimiterDb: -1,
  },
  cues: buildCues({
    bpm: 112,
    startBeat: 2,
    stepBeats: 1,
    pattern: [
      'C5', 'kick', 'E5', 'snare', 'G5', 'kick', 'C6/-7', '.', '.',
      'A5', 'kick', 'E5', 'snare', 'G5/+5', '.', '.',
      'F5', 'kick', 'A5', 'snare', 'C6', 'hat', 'B5', 'kick',
      'G5', 'snare', 'E5/+7', '.', '.', 'C5', 'kick', 'G5', 'clap', 'C6',
    ],
  }),
};
