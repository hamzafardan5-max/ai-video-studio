/**
 * Main entry point for Three.js Musical Shorts Pipeline
 * Handles preview UI, live playback, and composition management
 */

import * as THREE from 'three';
import { PhysicsEngine } from './engine/physics';
import { SceneManager } from './engine/scene';
import { AudioEngine } from './engine/audio';
import { initRenderMode, stepFrame, renderOfflineAudio, getRenderConfig, getCurrentFrame, resetToFrameZero, dispose } from './engine/exporter';
import { PRESETS, CompositionMetadata, FRAME_COUNT } from './engine/config';

// Composition registry
interface Composition {
  id: string;
  name: string;
  seed: number;
  durationFrames: number;
  init: (preset: keyof typeof PRESETS, canvas: HTMLCanvasElement) => Promise<void>;
}

const compositions: Map<string, Composition> = new Map();

// Register BallAnimation1
compositions.set('BallAnimation1', {
  id: 'BallAnimation1',
  name: 'BallAnimation1 - Interstellar Theme',
  seed: 0xC0FFEE,
  durationFrames: FRAME_COUNT,
  init: async (preset, canvas) => {
    await initRenderMode(preset, canvas, 'BallAnimation1');
  },
});

// State
let currentComposition: Composition | null = null;
let currentPreset: keyof typeof PRESETS = 'preview';
let animationFrameId: number | null = null;
let isPlaying: boolean = false;
let liveAudioEngine: AudioEngine | null = null;
let previewPhysicsEngine: PhysicsEngine | null = null;
let previewSceneManager: SceneManager | null = null;
let lastFrameTime: number = 0;
let accumulatedTime: number = 0;
const FIXED_DT = 1 / 60;

// DOM Elements
const canvasContainer = document.getElementById('canvas-container')!;
const compSelect = document.getElementById('comp-select') as HTMLSelectElement;
const resSelect = document.getElementById('res-select') as HTMLSelectElement;
const playBtn = document.getElementById('play-btn') as HTMLButtonElement;
const pauseBtn = document.getElementById('pause-btn') as HTMLButtonElement;
const resetBtn = document.getElementById('reset-btn') as HTMLButtonElement;
const downloadWavBtn = document.getElementById('download-wav-btn') as HTMLButtonElement;
const frameCounter = document.getElementById('frame-counter')!;
const resBadge = document.getElementById('res-badge')!;

// Canvas
let previewCanvas: HTMLCanvasElement | null = null;

// Initialize
async function init(): Promise<void> {
  // Populate composition dropdown
  compositions.forEach((comp, id) => {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = comp.name;
    compSelect.appendChild(option);
  });

  // Set default composition from URL param
  const urlParams = new URLSearchParams(window.location.search);
  const compParam = urlParams.get('comp') || 'BallAnimation1';
  if (compositions.has(compParam)) {
    compSelect.value = compParam;
  }

  // Set default resolution from URL param
  const resParam = urlParams.get('res') as keyof typeof PRESETS | null;
  if (resParam && PRESETS[resParam]) {
    resSelect.value = resParam;
    currentPreset = resParam;
  }

  // Create canvas
  createCanvas();

  // Load initial composition
  await loadComposition(compSelect.value);

  // Event listeners
  compSelect.addEventListener('change', async () => {
    await loadComposition(compSelect.value);
  });

  resSelect.addEventListener('change', async () => {
    currentPreset = resSelect.value as keyof typeof PRESETS;
    resBadge.textContent = currentPreset;
    await switchResolution(currentPreset);
  });

  playBtn.addEventListener('click', () => startPreview());
  pauseBtn.addEventListener('click', () => pausePreview());
  resetBtn.addEventListener('click', () => resetPreview());
  downloadWavBtn.addEventListener('click', () => downloadTestWav());

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (isPlaying) pausePreview(); else startPreview();
    } else if (e.code === 'KeyR') {
      resetPreview();
    }
  });

  // Start render loop
  requestAnimationFrame(renderLoop);
}

function createCanvas(): void {
  if (previewCanvas) {
    previewCanvas.remove();
  }

  const preset = PRESETS[currentPreset];
  previewCanvas = document.createElement('canvas');
  previewCanvas.width = preset.canvasWidth;
  previewCanvas.height = preset.canvasHeight;
  previewCanvas.style.width = `${preset.canvasWidth}px`;
  previewCanvas.style.height = `${preset.canvasHeight}px`;
  canvasContainer.appendChild(previewCanvas);
}

async function loadComposition(compId: string): Promise<void> {
  const comp = compositions.get(compId);
  if (!comp) return;

  // Cleanup previous
  stopPreview();
  dispose();
  if (previewSceneManager) {
    previewSceneManager.dispose();
    previewSceneManager = null;
  }
  if (liveAudioEngine) {
    liveAudioEngine.dispose();
    liveAudioEngine = null;
  }

  currentComposition = comp;
  currentFrameIndex = 0;
  updateFrameCounter();

  // Create new physics engine for preview
  previewPhysicsEngine = new PhysicsEngine(comp.seed);
  previewPhysicsEngine.generateTrajectory();

  // Create scene manager
  previewSceneManager = new SceneManager(previewCanvas!, currentPreset, previewPhysicsEngine);

  // Initialize audio engine for live preview
  liveAudioEngine = new AudioEngine();

  // Build score plan
  const trajectory = previewPhysicsEngine.getTrajectory();
  if (trajectory) {
    const scorePlan = liveAudioEngine.buildScorePlan(trajectory.events);
    // Don't initialize audio yet - wait for user gesture
  }

  // Render initial frame
  previewSceneManager.updateFrame(0);
  previewSceneManager.render();
}

async function switchResolution(presetName: keyof typeof PRESETS): Promise<void> {
  if (!previewCanvas || !previewSceneManager) return;

  const preset = PRESETS[presetName];
  previewCanvas.width = preset.canvasWidth;
  previewCanvas.height = preset.canvasHeight;
  previewCanvas.style.width = `${preset.canvasWidth}px`;
  previewCanvas.style.height = `${preset.canvasHeight}px`;

  previewSceneManager.setPreset(presetName);

  // Re-render current frame
  previewSceneManager.updateFrame(currentFrameIndex);
  previewSceneManager.render();
}

async function startPreview(): Promise<void> {
  if (isPlaying || !previewSceneManager || !previewPhysicsEngine || !liveAudioEngine) return;

  // Initialize audio on first user gesture
  await liveAudioEngine.initialize(true);

  // Build and play score
  const trajectory = previewPhysicsEngine.getTrajectory();
  if (trajectory) {
    const scorePlan = liveAudioEngine.buildScorePlan(trajectory.events);
    await liveAudioEngine.playLive(scorePlan);
  }

  isPlaying = true;
  lastFrameTime = performance.now();
  accumulatedTime = 0;
  playBtn.disabled = true;
  pauseBtn.disabled = false;
}

function pausePreview(): void {
  if (!isPlaying) return;

  isPlaying = false;
  if (liveAudioEngine) {
    liveAudioEngine.stopLive();
  }
  playBtn.disabled = false;
  pauseBtn.disabled = true;
}

function resetPreview(): void {
  pausePreview();
  currentFrameIndex = 0;
  if (previewSceneManager && previewPhysicsEngine) {
    previewSceneManager.updateFrame(0);
    previewSceneManager.render();
  }
  updateFrameCounter();
}

async function downloadTestWav(): Promise<void> {
  if (!previewPhysicsEngine) return;

  downloadWavBtn.disabled = true;
  downloadWavBtn.textContent = 'Rendering...';

  try {
    // Create temporary offline audio engine
    const offlineAudioEngine = new AudioEngine();
    await offlineAudioEngine.initialize(false);

    const trajectory = previewPhysicsEngine.getTrajectory();
    if (trajectory) {
      const scorePlan = offlineAudioEngine.buildScorePlan(trajectory.events);
      const wavBuffer = await offlineAudioEngine.renderOffline(scorePlan);

      // Download
      const blob = new Blob([wavBuffer], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${currentComposition?.id || 'BallAnimation1'}_test.wav`;
      a.click();
      URL.revokeObjectURL(url);
    }

    offlineAudioEngine.dispose();
  } catch (error) {
    console.error('Failed to render WAV:', error);
    alert('Failed to render WAV: ' + (error as Error).message);
  } finally {
    downloadWavBtn.disabled = false;
    downloadWavBtn.textContent = 'Download Test WAV';
  }
}

let currentFrameIndex: number = 0;

function renderLoop(currentTime: number): void {
  animationFrameId = requestAnimationFrame(renderLoop);

  if (isPlaying && previewSceneManager && previewPhysicsEngine) {
    const deltaTime = (currentTime - lastFrameTime) / 1000;
    lastFrameTime = currentTime;
    accumulatedTime += deltaTime;

    // Fixed timestep simulation
    while (accumulatedTime >= FIXED_DT && currentFrameIndex < FRAME_COUNT) {
      // Step physics
      previewSceneManager.updateFrame(currentFrameIndex);
      currentFrameIndex++;
      accumulatedTime -= FIXED_DT;
      updateFrameCounter();

      if (currentFrameIndex >= FRAME_COUNT) {
        pausePreview();
        currentFrameIndex = FRAME_COUNT - 1;
        break;
      }
    }

    // Render current frame
    previewSceneManager.render();
  } else {
    lastFrameTime = currentTime;
  }
}

function updateFrameCounter(): void {
  const totalFrames = currentComposition?.durationFrames || FRAME_COUNT;
  frameCounter.textContent = `${currentFrameIndex} / ${totalFrames}`;
}

// Global access for debugging
(window as any).previewSceneManager = () => previewSceneManager;
(window as any).previewPhysicsEngine = () => previewPhysicsEngine;
(window as any).liveAudioEngine = () => liveAudioEngine;
(window as any).currentComposition = () => currentComposition;

// Start
init().catch(console.error);

// Handle page unload
window.addEventListener('beforeunload', () => {
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  stopPreview();
  dispose();
  if (previewSceneManager) previewSceneManager.dispose();
  if (liveAudioEngine) liveAudioEngine.dispose();
});

function stopPreview(): void {
  pausePreview();
}