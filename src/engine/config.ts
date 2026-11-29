/**
 * Central configuration for the Three.js Musical Shorts Pipeline
 * All presets, constants, and shared types
 */

export const FIXED_DT = 1 / 60;
export const FPS = 60;
export const SAMPLE_RATE = 48000;

/** Video duration in seconds */
export const VIDEO_DURATION_SECONDS = 40;
/** Total frames for 40s at 60fps */
export const FRAME_COUNT = VIDEO_DURATION_SECONDS * FPS;

export interface PresetConfig {
  name: string;
  canvasWidth: number;
  canvasHeight: number;
  cubeTargetSize: number;
  pixelRatio: number;
}

export const PRESETS: Record<string, PresetConfig> = {
  preview: {
    name: 'preview',
    canvasWidth: 540,
    canvasHeight: 960,
    cubeTargetSize: 128,
    pixelRatio: 1,
  },
  '1080p': {
    name: '1080p',
    canvasWidth: 1080,
    canvasHeight: 1920,
    cubeTargetSize: 256,
    pixelRatio: 1,
  },
  '2k': {
    name: '2k',
    canvasWidth: 1440,
    canvasHeight: 2560,
    cubeTargetSize: 512,
    pixelRatio: 1,
  },
};

export const ASPECT_RATIO = 9 / 16;

export const SAFE_ZONES = {
  bottomPercent: 0.20,
  rightPercent: 0.15,
};

export const CAMERA_CONFIG = {
  fov: 45,
  near: 0.1,
  far: 200,
  followDamping: 0.08,
  followOffsetY: 2.5,
  minY: -10,
  maxY: 20,
};

export const BALL_CONFIG = {
  radius: 0.5,
  initialY: 18,
  initialX: 0,
  initialZ: 0,
  transmission: 0.95,
  ior: 1.52,
  thickness: 1.5,
  roughness: 0.02,
  reflectivity: 1.0,
  clearcoat: 1.0,
  clearcoatRoughness: 0.01,
};

export const PHYSICS_CONFIG = {
  gravity: -28,
  bounceDamping: 0.72,
  slideFriction: 0.02,
  airDrag: 0.001,
  maxSpeed: 45,
  collisionEpsilon: 0.02,
};

export const COLOR_PALETTE = {
  // Dark Obsidian & Cyber-Gold
  background: 0x050508,
  obsidianDark: 0x0a0a12,
  obsidianMid: 0x14141e,
  obsidianLight: 0x1e1e2e,
  slateGrid: 0x1a1a28,
  gold: 0xffd700,
  goldBright: 0xffeb3b,
  goldDark: 0xb8960e,
  titanium: 0x8a8a9a,
  titaniumLight: 0xb0b0c0,
  cyanGold: 0x00ffd5,
  cyanGoldBright: 0x40ffe8,
  amber: 0xffbf00,
  amberGlow: 0xffcc33,
  subBass: 0xff3300,
  chevronGlow: 0x00ff88,
  impactFlash: 0xffff44,
  fogColor: 0x030306,
};

export const OBSTACLE_CONFIG = {
  melodyRod: {
    radius: 0.35,
    height: 4.0,
    segments: 16,
    metalness: 0.85,
    roughness: 0.15,
    emissiveIntensity: 0,
    impactEmissiveIntensity: 2.5,
    impactDuration: 0.15,
    vibrationAmplitude: 0.02,
    vibrationFrequency: 40,
  },
  beatPeg: {
    sphereRadius: 0.28,
    ringRadius: 0.42,
    ringThickness: 0.06,
    metalness: 0.2,
    roughness: 0.1,
    emissiveIntensity: 0.8,
    pulseDuration: 0.08,
    shockwaveMaxRadius: 2.5,
    shockwaveDuration: 0.3,
  },
  pitchSlide: {
    tubeRadius: 0.45,
    tubeSegments: 12,
    radialSegments: 8,
    metalness: 0.6,
    roughness: 0.12,
    emissiveIntensity: 0.4,
    chevronSpacing: 0.8,
    chevronSize: 0.35,
  },
};

export const AUDIO_CONFIG = {
  masterVolume: -6,
  melodySynth: {
    type: 'fmsynth',
    harmonicity: 2.5,
    modulationIndex: 8,
    oscillator: { type: 'sine' },
    envelope: { attack: 0.005, decay: 0.15, sustain: 0.3, release: 0.8 },
    modulationEnvelope: { attack: 0.01, decay: 0.1, sustain: 0.5, release: 0.5 },
  },
  bassSynth: {
    type: 'monosynth',
    oscillator: { type: 'sawtooth', count: 3, spread: 15 },
    filter: { type: 'lowpass', frequency: 200, Q: 8 },
    envelope: { attack: 0.01, decay: 0.3, sustain: 0.4, release: 1.2 },
    filterEnvelope: { attack: 0.01, decay: 0.15, sustain: 0.3, release: 0.8, baseFrequency: 100, octaves: 3 },
  },
  kickSynth: {
    type: 'membranesynth',
    pitchDecay: 0.05,
    octaves: 4,
    oscillator: { type: 'sine' },
    envelope: { attack: 0.001, decay: 0.3, sustain: 0.01, release: 0.2 },
  },
  snareSynth: {
    type: 'noisesynth',
    noiseType: 'white',
    envelope: { attack: 0.001, decay: 0.15, sustain: 0, release: 0.1 },
  },
  hatSynth: {
    type: 'noisesynth',
    noiseType: 'brown',
    envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 },
  },
  slideSynth: {
    type: 'fmsynth',
    harmonicity: 1.5,
    modulationIndex: 12,
    oscillator: { type: 'sine' },
    envelope: { attack: 0.02, decay: 0, sustain: 1, release: 0.5 },
    modulationEnvelope: { attack: 0.02, decay: 0, sustain: 1, release: 0.3 },
  },
  reverb: {
    roomSize: 0.7,
    dampening: 3000,
    wet: 0.25,
  },
  limiter: {
    threshold: -6,
  },
};

export interface PhysicsEvent {
  frame: number;
  time: number;
  type: 'melody_rod' | 'beat_peg' | 'pitch_slide_enter' | 'pitch_slide_exit' | 'slide_note';
  position: { x: number; y: number; z: number };
  data: Record<string, unknown>;
}

export interface SimulationState {
  ballPosition: { x: number; y: number; z: number };
  ballVelocity: { x: number; y: number; z: number };
  onSlide: boolean;
  slideProgress: number;
  currentSlideIndex: number;
  frame: number;
}

export interface CompositionMetadata {
  id: string;
  name: string;
  durationFrames: number;
  fps: number;
  preset: keyof typeof PRESETS;
  seed: number;
}