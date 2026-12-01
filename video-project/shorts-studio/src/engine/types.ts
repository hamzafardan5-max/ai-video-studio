export type Vec2 = {x: number; y: number};

export type DrumName = 'kick' | 'snare' | 'hat' | 'clap' | 'bass';

export type RodObstacle = {
  id: string;
  kind: 'rod';
  a: Vec2;
  b: Vec2;
  radius: number;
  restitution: number;
  note: string;
};

export type PegObstacle = {
  id: string;
  kind: 'peg';
  c: Vec2;
  radius: number;
  restitution: number;
  drum: DrumName;
};

export type SlideObstacle = {
  id: string;
  kind: 'slide';
  points: Vec2[];
  thickness: number;
  restitution: number;
  fromNote: string;
  glideSemitones: number;
};

export type Obstacle = RodObstacle | PegObstacle | SlideObstacle;

export type Cue =
  | {time: number; kind: 'rod'; note: string}
  | {time: number; kind: 'peg'; drum: DrumName}
  | {time: number; kind: 'slide'; note: string; glide: number};

export type Palette = {
  background: string;
  wall: string;
  wallAccent: string;
  rod: string;
  rodGlow: string;
  peg: string;
  pegGlow: string;
  slide: string;
  slideGlow: string;
  ballTint: string;
};

export type AudioMix = {
  melodyVolumeDb: number;
  drumVolumeDb: number;
  glideVolumeDb: number;
  reverbWet: number;
  masterLimiterDb: number;
};

export type CompConfig = {
  id: string;
  title: string;
  seed: number;
  fps: 60;
  durationSec: number;
  physics: {
    shaftWidth: number;
    ballRadius: number;
    gravity: number;
    /** Quadratic air drag. Terminal velocity = sqrt(gravity / drag). 0.06 with gravity 24 -> 20 units/s. */
    drag: number;
    startX: number;
    startVx: number;
  };
  palette: Palette;
  audio: AudioMix;
  cues: Cue[];
};

export type SimParams = {
  fps: number;
  substeps: number;
  durationSec: number;
  shaftWidth: number;
  ballRadius: number;
  gravity: number;
  drag: number;
  startX: number;
  startY: number;
  startVx: number;
};

export type Hit = {
  obstacleId: string;
  kind: 'rod' | 'peg' | 'wall';
  time: number;
  frame: number;
  strength: number;
  note?: string;
  drum?: DrumName;
};

export type Glide = {
  obstacleId: string;
  startTime: number;
  endTime: number;
  fromMidi: number;
  toMidi: number;
  /** [timeSec, progress 0..1 along the slide] sampled once per video frame while in contact. */
  samples: [number, number][];
};

/** One entry per video frame: [ballX, ballY, ballRotation, cameraY]. */
export type TimelineFrame = [number, number, number, number];

export type Timeline = {
  version: 1;
  compId: string;
  fps: number;
  durationInFrames: number;
  ballRadius: number;
  shaftWidth: number;
  obstacles: Obstacle[];
  frames: TimelineFrame[];
  hits: Hit[];
  glides: Glide[];
  warnings: string[];
  audioFile: string | null;
  /** sha256 of the composition config + engine sources used to build this timeline. */
  sourceHash?: string;
  stats?: {cuesTotal: number; cuesPlaced: number; validationWarnings: number};
};
