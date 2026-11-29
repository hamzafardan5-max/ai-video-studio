/**
 * BallAnimation1 Composition
 * 40-second 9:16 vertical YouTube Short playing the Interstellar main theme
 * Dark Obsidian & Cyber-Gold color palette
 */

import { CompositionMetadata } from '../../engine/config';

export const BallAnimation1Metadata: CompositionMetadata = {
  id: 'BallAnimation1',
  name: 'BallAnimation1 - Interstellar Theme',
  durationFrames: 2400, // 40 seconds at 60fps
  fps: 60,
  preset: '1080p',
  seed: 0xC0FFEE,
};

// Export for registration
export default BallAnimation1Metadata;

// Composition-specific configuration overrides
export const BALL_ANIMATION_1_CONFIG = {
  // Override any engine configs specific to this composition
  theme: {
    name: 'Interstellar Main Theme',
    key: 'A minor',
    tempo: 60, // BPM - slow and spacious
    timeSignature: '4/4',
  },
  visual: {
    colorPalette: 'Dark Obsidian & Cyber-Gold',
    backgroundStyle: 'dark brushed-slate procedural grid',
    heroBall: 'high-reflection optical crystal glass sphere with live CubeCamera reflections',
    melodyRods: 'brushed gold/titanium with bright cyan-gold impact flashes',
    beatPegs: 'glowing amber rings with deep sub-bass kicks',
    pitchSlides: '3 sweeping curved slides with glowing chevron textures',
  },
  audio: {
    melody: 'A-minor / E5 / B4 / C5 arpeggio escalating in tempo and octave intensity',
    bass: 'sub-bass kick on beat pegs',
    slides: 'smooth pitch glides following chevron curves',
    reverb: 'large hall, 25% wet',
    masterBus: 'limiter at -6dB',
  },
  camera: {
    tracking: 'damped vertical follow with 0.08 damping',
    offsetY: 2.5,
    bounds: { min: -10, max: 20 },
  },
  timing: {
    motionStartFrame: 0, // Start immediately
    escalationPoints: [
      { frame: 600, description: 'First octave shift' },    // 10s
      { frame: 1200, description: 'Tempo increase' },        // 20s
      { frame: 1800, description: 'Second octave shift' },   // 30s
      { frame: 2200, description: 'Final climax' },          // 36.7s
    ],
  },
};