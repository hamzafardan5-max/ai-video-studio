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
  visual: {theme: 'original'},
  audio: {
    pianoVolumeDb: -8,
    reverbWet: 0.28,
    masterLimiterDb: -1,
  },
  cues: buildCues({
    bpm: 112,
    startBeat: 2,
    stepBeats: 1,
    pattern: [
      'C5', '.', 'E5', '.', 'G5', '.', 'C6/-7', '.', '.',
      'A5', '.', 'E5', '.', 'G5/+5', '.', '.',
      'F5', '.', 'A5', '.', 'C6', '.', 'B5', '.',
      'G5', '.', 'E5/+7', '.', '.', 'C5', '.', 'G5', '.', 'C6',
    ],
  }),
};
