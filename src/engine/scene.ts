/**
 * Scene management for Three.js Musical Shorts Pipeline
 * Handles scene, camera, lighting, environment, post-processing
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PRESETS, PresetConfig, CAMERA_CONFIG, COLOR_PALETTE, BALL_CONFIG } from './config';
import { MaterialManager } from './materials';
import { PhysicsEngine, Obstacle } from './physics';

export interface SceneObjects {
  ball: THREE.Mesh;
  ballCubeCamera: THREE.CubeCamera;
  ballCubeTarget: THREE.WebGLCubeRenderTarget;
  shaft: THREE.Group;
  melodyRods: THREE.Group;
  beatPegs: THREE.Group;
  pitchSlides: THREE.Group;
  impactFlashes: THREE.Group;
  slideChevrons: THREE.Group;
}

export class SceneManager {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private materialManager: MaterialManager;
  private physicsEngine: PhysicsEngine;
  private preset: PresetConfig;
  private objects: SceneObjects | null = null;
  private pmremGenerator: THREE.PMREMGenerator;
  private envMap: THREE.Texture | null = null;
  private animationFrameId: number | null = null;
  private currentFrame: number = 0;
  private targetCameraY: number = 0;
  private impactFlashes: Map<string, { mesh: THREE.Mesh; life: number }> = new Map();
  private pegPulses: Map<string, { mesh: THREE.Mesh; ring: THREE.Mesh; shockwave: THREE.Mesh; life: number }> = new Map();
  private rodVibrations: Map<string, { mesh: THREE.Mesh; originalY: number; phase: number }> = new Map();
  private slideSynthParams: Map<number, { frequency: number; progress: number }> = new Map();

  constructor(
    canvas: HTMLCanvasElement,
    presetName: keyof typeof PRESETS = 'preview',
    physicsEngine: PhysicsEngine
  ) {
    this.preset = PRESETS[presetName];
    this.physicsEngine = physicsEngine;
    this.materialManager = new MaterialManager(presetName);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(this.preset.canvasWidth, this.preset.canvasHeight, false);
    this.renderer.setPixelRatio(this.preset.pixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(COLOR_PALETTE.background);
    this.scene.fog = new THREE.FogExp2(COLOR_PALETTE.fogColor, 0.025);

    // Camera
    this.camera = new THREE.PerspectiveCamera(
      CAMERA_CONFIG.fov,
      this.preset.canvasWidth / this.preset.canvasHeight,
      CAMERA_CONFIG.near,
      CAMERA_CONFIG.far
    );
    this.camera.position.set(0, 8, 12);
    this.camera.lookAt(0, 0, 0);

    // PMREM Generator for environment
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    // Post-processing
    this.composer = new EffectComposer(this.renderer);
    this.setupPostProcessing();

    // Build scene
    this.buildScene();

    // Set initial target camera Y to ball position
    this.targetCameraY = BALL_CONFIG.initialY;
  }

  private setupPostProcessing(): void {
    // Render pass
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    // Bloom pass
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.preset.canvasWidth, this.preset.canvasHeight),
      0.6,  // strength
      0.4,  // radius
      0.85  // threshold
    );
    bloomPass.threshold = 0.85;
    bloomPass.strength = 0.6;
    bloomPass.radius = 0.4;
    this.composer.addPass(bloomPass);
  }

  private buildScene(): void {
    this.createEnvironment();
    this.createShaft();
    this.createObstacles();
    this.createHeroBall();
    this.createImpactSystems();
    this.setupLighting();
  }

  private createEnvironment(): void {
    // RoomEnvironment for reflections
    const roomEnv = new RoomEnvironment();
    const envMap = this.pmremGenerator.fromScene(roomEnv).texture;
    this.envMap = envMap;
    this.scene.environment = envMap;
    roomEnv.dispose();
  }

  private createShaft(): void {
    const shaft = new THREE.Group();
    const shaftHeight = 50;
    const shaftRadius = 8;
    const wallThickness = 0.5;

    // Walls - cylindrical segments
    const wallGeometry = new THREE.CylinderGeometry(
      shaftRadius, shaftRadius, shaftHeight, 16, 1, true
    );
    const wallMaterial = this.materialManager.getMaterial('shaftWall')!;
    const walls = new THREE.Mesh(wallGeometry, wallMaterial);
    walls.position.y = -shaftHeight / 2 + BALL_CONFIG.initialY;
    walls.receiveShadow = true;
    shaft.add(walls);

    // Floor
    const floorGeometry = new THREE.CylinderGeometry(shaftRadius, shaftRadius, wallThickness, 16, 1, false);
    const floorMaterial = this.materialManager.getMaterial('shaftFloor')!;
    const floor = new THREE.Mesh(floorGeometry, floorMaterial);
    floor.position.y = -shaftHeight / 2 + BALL_CONFIG.initialY;
    floor.receiveShadow = true;
    shaft.add(floor);

    // Ceiling
    const ceiling = new THREE.Mesh(floorGeometry, floorMaterial);
    ceiling.position.y = shaftHeight / 2 + BALL_CONFIG.initialY;
    ceiling.rotation.x = Math.PI;
    ceiling.receiveShadow = true;
    shaft.add(ceiling);

    // Accent rings at intervals
    const accentMaterial = this.materialManager.getMaterial('accentStrip')!;
    for (let i = 0; i < 10; i++) {
      const y = -shaftHeight / 2 + BALL_CONFIG.initialY + i * (shaftHeight / 9);
      const ringGeometry = new THREE.TorusGeometry(shaftRadius - 0.1, 0.08, 8, 32);
      const ring = new THREE.Mesh(ringGeometry, accentMaterial);
      ring.position.y = y;
      ring.receiveShadow = true;
      shaft.add(ring);
    }

    // Vertical accent strips
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const x = Math.cos(angle) * (shaftRadius - 0.2);
      const z = Math.sin(angle) * (shaftRadius - 0.2);
      const stripGeometry = new THREE.BoxGeometry(0.15, shaftHeight, 0.05);
      const strip = new THREE.Mesh(stripGeometry, accentMaterial);
      strip.position.set(x, BALL_CONFIG.initialY, z);
      strip.receiveShadow = true;
      shaft.add(strip);
    }

    this.scene.add(shaft);
    if (this.objects) this.objects.shaft = shaft;
  }

  private createObstacles(): void {
    const obstacles = this.physicsEngine.getObstacles();
    const slideCurves = this.physicsEngine.getSlideCurves();

    // Melody Rods
    const melodyRods = new THREE.Group();
    for (const obs of obstacles.filter(o => o.type === 'melody_rod')) {
      const rodGeometry = new THREE.CylinderGeometry(
        OBSTACLE_CONFIG.melodyRod.radius,
        OBSTACLE_CONFIG.melodyRod.radius,
        OBSTACLE_CONFIG.melodyRod.height,
        OBSTACLE_CONFIG.melodyRod.segments
      );
      const rodMaterial = this.materialManager.getMaterial('melodyRod')!.clone();
      const rod = new THREE.Mesh(rodGeometry, rodMaterial);
      rod.position.set(obs.position.x, obs.position.y, obs.position.z);
      rod.castShadow = true;
      rod.receiveShadow = true;
      rod.userData = { obstacleId: obs.id, type: 'melody_rod', data: obs.data };
      melodyRods.add(rod);

      // Store for vibration
      this.rodVibrations.set(obs.id, { mesh: rod, originalY: obs.position.y, phase: 0 });
    }
    this.scene.add(melodyRods);

    // Beat Pegs
    const beatPegs = new THREE.Group();
    for (const obs of obstacles.filter(o => o.type === 'beat_peg')) {
      const pegGroup = new THREE.Group();

      // Sphere core
      const sphereGeometry = new THREE.SphereGeometry(OBSTACLE_CONFIG.beatPeg.sphereRadius, 16, 16);
      const sphereMaterial = this.materialManager.getMaterial('beatPegSphere')!.clone();
      const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
      sphere.castShadow = true;
      pegGroup.add(sphere);

      // Glowing ring
      const ringGeometry = new THREE.RingGeometry(
        OBSTACLE_CONFIG.beatPeg.ringRadius - OBSTACLE_CONFIG.beatPeg.ringThickness,
        OBSTACLE_CONFIG.beatPeg.ringRadius,
        32
      );
      const ringMaterial = this.materialManager.getMaterial('beatPegRing')!.clone();
      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 1;
      pegGroup.add(ring);

      pegGroup.position.set(obs.position.x, obs.position.y, obs.position.z);
      pegGroup.userData = { obstacleId: obs.id, type: 'beat_peg', data: obs.data, sphere, ring };
      beatPegs.add(pegGroup);

      this.pegPulses.set(obs.id, { mesh: sphere, ring, shockwave: null as any, life: 0 });
    }
    this.scene.add(beatPegs);

    // Pitch Slides
    const pitchSlides = new THREE.Group();
    const slideChevrons = new THREE.Group();

    for (let i = 0; i < slideCurves.length; i++) {
      const curveData = slideCurves[i];
      const curve = new THREE.CatmullRomCurve3(curveData.points);
      const tubeGeometry = new THREE.TubeGeometry(
        curve,
        64,
        OBSTACLE_CONFIG.pitchSlide.tubeRadius,
        OBSTACLE_CONFIG.pitchSlide.tubeSegments,
        false
      );
      const tubeMaterial = this.materialManager.getMaterial('pitchSlideTube')!.clone();
      const tube = new THREE.Mesh(tubeGeometry, tubeMaterial);
      tube.castShadow = true;
      tube.receiveShadow = true;
      tube.userData = { slideIndex: curveData.index, curve };
      pitchSlides.add(tube);

      // Chevron indicators along the slide
      const chevronMaterial = this.materialManager.getMaterial('pitchSlideChevron')!.clone();
      const chevronCount = Math.ceil(curve.getLength() / OBSTACLE_CONFIG.pitchSlide.chevronSpacing);
      for (let j = 0; j < chevronCount; j++) {
        const t = (j + 0.5) / chevronCount;
        const point = curve.getPoint(t);
        const tangent = curve.getTangent(t);
        const normal = new THREE.Vector3(0, 1, 0).cross(tangent).normalize();
        const binormal = new THREE.Vector3().crossVectors(tangent, normal).normalize();

        const chevronGeometry = new THREE.PlaneGeometry(
          OBSTACLE_CONFIG.pitchSlide.chevronSize,
          OBSTACLE_CONFIG.pitchSlide.chevronSize
        );
        const chevron = new THREE.Mesh(chevronGeometry, chevronMaterial);
        chevron.position.copy(point);
        chevron.lookAt(point.clone().add(tangent));
        chevron.rotateY(Math.PI / 2);
        chevron.renderOrder = 2;
        slideChevrons.add(chevron);
      }
    }
    this.scene.add(pitchSlides);
    this.scene.add(slideChevrons);

    // Impact flashes group
    const impactFlashes = new THREE.Group();
    this.scene.add(impactFlashes);

    this.objects = {
      ball: null as any,
      ballCubeCamera: null as any,
      ballCubeTarget: null as any,
      shaft: shaft,
      melodyRods,
      beatPegs,
      pitchSlides,
      impactFlashes,
      slideChevrons,
    };
  }

  private createHeroBall(): void {
    const ballGeometry = new THREE.SphereGeometry(BALL_CONFIG.radius, 64, 64);
    const ballMaterial = this.materialManager.getMaterial('ball')!.clone();
    ballMaterial.envMap = this.envMap;
    ballMaterial.envMapIntensity = 1.5;
    ballMaterial.needsUpdate = true;

    const ball = new THREE.Mesh(ballGeometry, ballMaterial);
    ball.position.set(BALL_CONFIG.initialX, BALL_CONFIG.initialY, BALL_CONFIG.initialZ);
    ball.castShadow = true;
    ball.receiveShadow = true;

    // Cube camera for reflections
    const cubeTarget = new THREE.WebGLCubeRenderTarget(this.preset.cubeTargetSize, {
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      colorSpace: THREE.SRGBColorSpace,
    });
    const cubeCamera = new THREE.CubeCamera(0.1, 100, cubeTarget);
    cubeCamera.position.copy(ball.position);

    ball.userData = { cubeCamera, cubeTarget };

    this.objects!.ball = ball;
    this.objects!.ballCubeCamera = cubeCamera;
    this.objects!.ballCubeTarget = cubeTarget;
    this.scene.add(ball);
    this.scene.add(cubeCamera);
  }

  private createImpactSystems(): void {
    // Impact flash geometry (reused)
    const flashGeometry = new THREE.PlaneGeometry(2, 2);
    const flashMaterial = this.materialManager.getMaterial('impactFlash')!.clone();
    // We'll create instances as needed
    (this.objects!.impactFlashes as THREE.Group).userData = { flashGeometry, flashMaterial };
  }

  private setupLighting(): void {
    // Ambient
    const ambient = new THREE.AmbientLight(0x222233, 0.4);
    this.scene.add(ambient);

    // Key light - top down warm
    const keyLight = new THREE.DirectionalLight(0xfff0d0, 1.2);
    keyLight.position.set(5, 20, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 50;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    // Fill light - cyan/gold rim
    const fillLight = new THREE.DirectionalLight(0x00ffd5, 0.5);
    fillLight.position.set(-8, 5, -8);
    this.scene.add(fillLight);

    // Accent lights at rod positions
    const obstacles = this.physicsEngine.getObstacles();
    for (const obs of obstacles.filter(o => o.type === 'melody_rod')) {
      const accentLight = new THREE.PointLight(0x00ffd5, 0.3, 8);
      accentLight.position.set(obs.position.x, obs.position.y, obs.position.z);
      accentLight.castShadow = false;
      this.scene.add(accentLight);
    }

    // Subtle pulsing light at bottom
    const bottomLight = new THREE.PointLight(0xffbf00, 0.4, 15);
    bottomLight.position.set(0, -15, 0);
    this.scene.add(bottomLight);
  }

  /** Update scene for a specific frame (deterministic) */
  updateFrame(frame: number): PhysicsEvent[] {
    this.currentFrame = frame;

    if (!this.objects) return [];

    const trajectory = this.physicsEngine.getTrajectory();
    if (!trajectory) return [];

    const pos = trajectory.positions;
    const ballX = pos[frame * 3];
    const ballY = pos[frame * 3 + 1];
    const ballZ = pos[frame * 3 + 2];

    // Update ball position
    this.objects.ball.position.set(ballX, ballY, ballZ);
    this.objects.ballCubeCamera.position.set(ballX, ballY, ballZ);

    // Update camera with damped follow
    this.targetCameraY = ballY + CAMERA_CONFIG.followOffsetY;
    this.targetCameraY = Math.max(CAMERA_CONFIG.minY, Math.min(CAMERA_CONFIG.maxY, this.targetCameraY));
    this.camera.position.y += (this.targetCameraY - this.camera.position.y) * CAMERA_CONFIG.followDamping;
    this.camera.lookAt(ballX, this.camera.position.y - 2, ballZ);

    // Update cube camera reflections
    this.updateCubeCamera();

    // Update impact flashes
    this.updateImpactFlashes();

    // Update peg pulses
    this.updatePegPulses();

    // Update rod vibrations
    this.updateRodVibrations();

    // Return events for this frame
    return trajectory.events.filter(e => e.frame === frame);
  }

  private updateCubeCamera(): void {
    if (!this.objects) return;
    const { ball, ballCubeCamera, ballCubeTarget } = this.objects;
    ball.visible = false;
    ballCubeCamera.update(this.renderer, this.scene);
    ball.visible = true;
    // Update ball material envMap
    const ballMaterial = ball.material as THREE.MeshPhysicalMaterial;
    ballMaterial.envMap = ballCubeTarget.texture;
    ballMaterial.needsUpdate = true;
  }

  private updateImpactFlashes(): void {
    const flashesGroup = this.objects!.impactFlashes;
    const toDelete: string[] = [];

    this.impactFlashes.forEach((flash, id) => {
      flash.life -= FIXED_DT;
      const intensity = Math.max(0, flash.life / 0.15);
      flash.mesh.material.opacity = intensity * 0.9;
      flash.mesh.scale.setScalar(1 + (1 - intensity) * 2);
      flash.mesh.lookAt(this.camera.position);

      if (flash.life <= 0) {
        flashesGroup.remove(flash.mesh);
        flash.mesh.geometry.dispose();
        (flash.mesh.material as THREE.Material).dispose();
        toDelete.push(id);
      }
    });

    toDelete.forEach(id => this.impactFlashes.delete(id));
  }

  private updatePegPulses(): void {
    this.pegPulses.forEach((pulse, id) => {
      if (pulse.life > 0) {
        pulse.life -= FIXED_DT;
        const intensity = Math.max(0, pulse.life / 0.3);

        // Sphere pulse
        const sphereMat = pulse.mesh.material as THREE.MeshStandardMaterial;
        sphereMat.emissiveIntensity = intensity * 2;

        // Ring pulse
        const ringMat = pulse.ring.material as THREE.MeshBasicMaterial;
        ringMat.opacity = intensity * 0.85;
        pulse.ring.scale.setScalar(1 + (1 - intensity) * 1.5);

        // Shockwave
        if (pulse.shockwave) {
          const shockMat = pulse.shockwave.material as THREE.MeshBasicMaterial;
          shockMat.opacity = intensity * 0.6;
          pulse.shockwave.scale.setScalar(1 + (1 - intensity) * 5);
        }

        if (pulse.life <= 0) {
          sphereMat.emissiveIntensity = 0.8;
          ringMat.opacity = 0.85;
          if (pulse.shockwave) {
            this.objects!.impactFlashes.remove(pulse.shockwave);
            pulse.shockwave.geometry.dispose();
            (pulse.shockwave.material as THREE.Material).dispose();
            pulse.shockwave = null as any;
          }
        }
      }
    });
  }

  private updateRodVibrations(): void {
    this.rodVibrations.forEach((rodData, id) => {
      rodData.phase += FIXED_DT * OBSTACLE_CONFIG.melodyRod.vibrationFrequency;
      const vibration = Math.sin(rodData.phase) * OBSTACLE_CONFIG.melodyRod.vibrationAmplitude;
      rodData.mesh.position.y = rodData.originalY + vibration;
    });
  }

  /** Trigger impact flash at position */
  triggerImpactFlash(position: THREE.Vector3, color: number = COLOR_PALETTE.impactFlash): void {
    const flashesGroup = this.objects!.impactFlashes;
    const { flashGeometry, flashMaterial } = flashesGroup.userData;

    const flashMat = flashMaterial.clone();
    flashMat.color.setHex(color);

    const flash = new THREE.Mesh(flashGeometry, flashMat);
    flash.position.copy(position);
    flash.lookAt(this.camera.position);
    flash.renderOrder = 10;
    flashesGroup.add(flash);

    const id = `flash_${Date.now()}_${Math.random()}`;
    this.impactFlashes.set(id, { mesh: flash, life: 0.15 });
  }

  /** Trigger peg pulse */
  triggerPegPulse(obstacleId: string, type: string): void {
    const pulse = this.pegPulses.get(obstacleId);
    if (!pulse) return;

    pulse.life = 0.3;

    // Create shockwave ring
    if (!pulse.shockwave) {
      const shockGeometry = new THREE.RingGeometry(0.1, 0.15, 32);
      const shockMaterial = this.materialManager.getMaterial('beatPegShockwave')!.clone();
      const shockwave = new THREE.Mesh(shockGeometry, shockMaterial);
      shockwave.rotation.x = -Math.PI / 2;
      shockwave.renderOrder = 2;
      pulse.mesh.parent!.add(shockwave);
      pulse.shockwave = shockwave;
    }
    pulse.shockwave.position.copy(pulse.mesh.position);
    pulse.shockwave.scale.setScalar(0.1);
    pulse.shockwave.material.opacity = 0.6;

    // Color by type
    const sphereMat = pulse.mesh.material as THREE.MeshStandardMaterial;
    const ringMat = pulse.ring.material as THREE.MeshBasicMaterial;
    if (type === 'kick') {
      sphereMat.emissive.setHex(COLOR_PALETTE.subBass);
      ringMat.color.setHex(COLOR_PALETTE.subBass);
    } else if (type === 'snare') {
      sphereMat.emissive.setHex(COLOR_PALETTE.amber);
      ringMat.color.setHex(COLOR_PALETTE.amber);
    } else {
      sphereMat.emissive.setHex(COLOR_PALETTE.gold);
      ringMat.color.setHex(COLOR_PALETTE.gold);
    }
  }

  /** Trigger rod impact */
  triggerRodImpact(obstacleId: string): void {
    const rodData = this.rodVibrations.get(obstacleId);
    if (!rodData) return;

    // Boost vibration phase
    rodData.phase += Math.PI * 2;

    // Flash material
    const rodMat = rodData.mesh.material as THREE.MeshStandardMaterial;
    rodMat.emissiveIntensity = OBSTACLE_CONFIG.melodyRod.impactEmissiveIntensity;
    setTimeout(() => {
      rodMat.emissiveIntensity = 0;
    }, OBSTACLE_CONFIG.melodyRod.impactDuration * 1000);
  }

  /** Render one frame */
  render(): void {
    this.composer.render();
  }

  /** Resize for new preset */
  setPreset(presetName: keyof typeof PRESETS): void {
    this.preset = PRESETS[presetName];
    this.renderer.setSize(this.preset.canvasWidth, this.preset.canvasHeight, false);
    this.renderer.setPixelRatio(this.preset.pixelRatio);
    this.camera.aspect = this.preset.canvasWidth / this.preset.canvasHeight;
    this.camera.updateProjectionMatrix();
    this.composer.setSize(this.preset.canvasWidth, this.preset.canvasHeight);

    // Recreate cube camera target
    if (this.objects) {
      const newTarget = new THREE.WebGLCubeRenderTarget(this.preset.cubeTargetSize, {
        format: THREE.RGBAFormat,
        type: THREE.HalfFloatType,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        colorSpace: THREE.SRGBColorSpace,
      });
      this.objects.ballCubeTarget.dispose();
      this.objects.ballCubeTarget = newTarget;
      this.objects.ballCubeCamera.renderTarget = newTarget;

      // Update materials
      this.materialManager.setPreset(presetName);
      this.rebuildMaterials();
    }
  }

  private rebuildMaterials(): void {
    // Ball material
    const ballMat = this.objects!.ball.material as THREE.MeshPhysicalMaterial;
    ballMat.envMap = this.objects!.ballCubeTarget.texture;
    ballMat.needsUpdate = true;

    // Obstacle materials would need updating too - simplified for now
  }

  /** Get current camera for external use */
  getCamera(): THREE.PerspectiveCamera {
    return this.camera;
  }

  /** Get renderer */
  getRenderer(): THREE.WebGLRenderer {
    return this.renderer;
  }

  /** Get scene */
  getScene(): THREE.Scene {
    return this.scene;
  }

  /** Get objects */
  getObjects(): SceneObjects | null {
    return this.objects;
  }

  /** Dispose all resources */
  dispose(): void {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
    }
    this.materialManager.dispose();
    this.pmremGenerator.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.envMap?.dispose();
    this.objects?.ballCubeTarget.dispose();
    this.scene.clear();
  }
}

// Import OBSTACLE_CONFIG for use in scene
import { OBSTACLE_CONFIG } from './config';