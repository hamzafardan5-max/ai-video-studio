/**
 * Export/Render manager for deterministic frame capture and offline audio
 * Exposes window.initRenderMode, window.stepFrame, window.renderOfflineAudio
 */

import * as THREE from 'three';
import { PhysicsEngine } from './physics';
import { SceneManager } from './scene';
import { AudioEngine, ScorePlan } from './audio';
import { PRESETS, PresetConfig, FRAME_COUNT, FIXED_DT, CompositionMetadata } from './config';

export interface RenderConfig {
  preset: PresetConfig;
  frameCount: number;
  composition: CompositionMetadata;
}

let currentSceneManager: SceneManager | null = null;
let currentPhysicsEngine: PhysicsEngine | null = null;
let currentAudioEngine: AudioEngine | null = null;
let currentRenderConfig: RenderConfig | null = null;
let currentCanvas: HTMLCanvasElement | null = null;
let isCaptureMode: boolean = false;
let scorePlan: ScorePlan | null = null;
let currentFrameIndex: number = 0;
let compositionId: string = 'BallAnimation1';

/** Initialize capture mode with a specific preset */
export async function initRenderMode(
  presetName: keyof typeof PRESETS = '1080p',
  canvas?: HTMLCanvasElement,
  compId: string = 'BallAnimation1'
): Promise<RenderConfig> {
  compositionId = compId;
  isCaptureMode = true;

  const preset = PRESETS[presetName];
  currentFrameIndex = 0;

  // Use provided canvas or create one
  if (canvas) {
    currentCanvas = canvas;
  } else if (!currentCanvas) {
    currentCanvas = document.createElement('canvas');
    document.body.appendChild(currentCanvas);
  }

  // Create physics engine with fixed seed for determinism
  const seed = 0xC0FFEE; // Fixed seed for BallAnimation1
  currentPhysicsEngine = new PhysicsEngine(seed);
  const trajectory = currentPhysicsEngine.generateTrajectory();

  // Create scene manager
  currentSceneManager = new SceneManager(currentCanvas, presetName, currentPhysicsEngine);

  // Create audio engine (offline mode)
  currentAudioEngine = new AudioEngine();
  await currentAudioEngine.initialize(false); // false = not live mode

  // Build score plan from physics events
  scorePlan = currentAudioEngine.buildScorePlan(trajectory.events);

  // Create render config
  currentRenderConfig = {
    preset,
    frameCount: FRAME_COUNT,
    composition: {
      id: compositionId,
      name: 'BallAnimation1',
      durationFrames: FRAME_COUNT,
      fps: 60,
      preset: presetName,
      seed,
    },
  };

  // Reset scene to frame 0
  currentSceneManager.updateFrame(0);

  return currentRenderConfig;
}

/** Step exactly one frame and render */
export function stepFrame(frameIndex: number): { done: boolean; events: any[] } {
  if (!currentSceneManager || !currentPhysicsEngine || !currentRenderConfig) {
    throw new Error('initRenderMode must be called before stepFrame');
  }

  // Enforce sequential frames for determinism (but allow reset to 0)
  if (frameIndex !== currentFrameIndex && frameIndex !== 0) {
    console.warn(`stepFrame called with non-sequential index: ${frameIndex} (expected ${currentFrameIndex})`);
  }

  currentFrameIndex = frameIndex;

  // Update scene for this frame
  const events = currentSceneManager.updateFrame(frameIndex);

  // Handle events for visual effects
  for (const event of events) {
    handleVisualEvent(event);
  }

  // Render
  currentSceneManager.render();

  const done = frameIndex >= currentRenderConfig.frameCount - 1;

  return { done, events };
}

/** Handle visual events from physics */
function handleVisualEvent(event: any): void {
  if (!currentSceneManager) return;

  const position = new THREE.Vector3(event.position.x, event.position.y, event.position.z);

  switch (event.type) {
    case 'melody_rod':
      currentSceneManager.triggerImpactFlash(position, 0x00ffe8); // cyan-gold
      currentSceneManager.triggerRodImpact(`melody_rod_${event.data.index}`);
      break;
    case 'beat_peg':
      currentSceneManager.triggerImpactFlash(position, 0xffbf00); // amber
      currentSceneManager.triggerPegPulse(`beat_peg_${event.data.index}`, event.data.type);
      break;
    case 'pitch_slide_enter':
      currentSceneManager.triggerImpactFlash(position, 0x00ff88); // chevron glow
      break;
    case 'pitch_slide_exit':
      currentSceneManager.triggerImpactFlash(position, 0x00ff88);
      break;
  }
}

/** Render full offline audio to WAV ArrayBuffer */
export async function renderOfflineAudio(): Promise<ArrayBuffer> {
  if (!currentAudioEngine || !scorePlan) {
    throw new Error('initRenderMode must be called before renderOfflineAudio');
  }

  return currentAudioEngine.renderOffline(scorePlan);
}

/** Get current render config */
export function getRenderConfig(): RenderConfig | null {
  return currentRenderConfig;
}

/** Get current frame index */
export function getCurrentFrame(): number {
  return currentFrameIndex;
}

/** Reset to frame 0 */
export function resetToFrameZero(): void {
  currentFrameIndex = 0;
  if (currentSceneManager && currentPhysicsEngine) {
    currentSceneManager.updateFrame(0);
    currentSceneManager.render();
  }
}

/** Cleanup resources */
export function dispose(): void {
  if (currentSceneManager) {
    currentSceneManager.dispose();
    currentSceneManager = null;
  }
  if (currentPhysicsEngine) {
    currentPhysicsEngine = null;
  }
  if (currentAudioEngine) {
    currentAudioEngine.dispose();
    currentAudioEngine = null;
  }
  currentRenderConfig = null;
  scorePlan = null;
  currentFrameIndex = 0;
  isCaptureMode = false;
}

/** Check if in capture mode */
export function isInCaptureMode(): boolean {
  return isCaptureMode;
}

/** Expose to window for headless rendering */
if (typeof window !== 'undefined') {
  (window as any).initRenderMode = initRenderMode;
  (window as any).stepFrame = stepFrame;
  (window as any).renderOfflineAudio = renderOfflineAudio;
  (window as any).getRenderConfig = getRenderConfig;
  (window as any).getCurrentFrame = getCurrentFrame;
  (window as any).resetToFrameZero = resetToFrameZero;
  (window as any).dispose = dispose;
  (window as any).FRAME_COUNT = FRAME_COUNT;
}