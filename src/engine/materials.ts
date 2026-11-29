/**
 * Procedural materials and textures for the musical shorts pipeline
 * All textures generated locally via Canvas - no external assets
 */

import * as THREE from 'three';
import { COLOR_PALETTE, OBSTACLE_CONFIG, PRESETS, PresetConfig } from './config';

export class MaterialManager {
  private materials: Map<string, THREE.Material> = new Map();
  private textures: Map<string, THREE.Texture> = new Map();
  private preset: PresetConfig;

  constructor(presetName: keyof typeof PRESETS = 'preview') {
    this.preset = PRESETS[presetName];
    this.generateAllTextures();
    this.createAllMaterials();
  }

  setPreset(presetName: keyof typeof PRESETS): void {
    this.preset = PRESETS[presetName];
    this.dispose();
    this.materials.clear();
    this.textures.clear();
    this.generateAllTextures();
    this.createAllMaterials();
  }

  private generateAllTextures(): void {
    this.generateSlateGridTexture();
    this.generateBrushedMetalTexture();
    this.generateChevronTexture();
    this.generateImpactFlashTexture();
    this.generateGlowTexture();
  }

  private generateSlateGridTexture(): void {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Dark slate base
    const baseColor = COLOR_PALETTE.slateGrid;
    ctx.fillStyle = `#${baseColor.toString(16).padStart(6, '0')}`;
    ctx.fillRect(0, 0, size, size);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(255, 215, 0, 0.04)';
    ctx.lineWidth = 1;
    const gridSpacing = 32;
    for (let x = 0; x <= size; x += gridSpacing) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    for (let y = 0; y <= size; y += gridSpacing) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }

    // Add subtle noise/grain
    const imageData = ctx.getImageData(0, 0, size, size);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const noise = (Math.random() - 0.5) * 8;
      data[i] = Math.max(0, Math.min(255, data[i] + noise));
      data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + noise));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + noise));
    }
    ctx.putImageData(imageData, 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(20, 20);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    this.textures.set('slateGrid', texture);
  }

  private generateBrushedMetalTexture(): void {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Base titanium color
    const baseR = 0x8a, baseG = 0x8a, baseB = 0x9a;
    ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
    ctx.fillRect(0, 0, size, size);

    // Brushed lines
    for (let y = 0; y < size; y += 1) {
      const variation = (Math.random() - 0.5) * 18;
      const r = Math.max(0, Math.min(255, baseR + variation));
      const g = Math.max(0, Math.min(255, baseG + variation));
      const b = Math.max(0, Math.min(255, baseB + variation));
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(0, y, size, 1);
    }

    // Add subtle horizontal highlights
    ctx.globalCompositeOperation = 'overlay';
    for (let i = 0; i < 20; i++) {
      const y = Math.random() * size;
      const h = 2 + Math.random() * 4;
      const gradient = ctx.createLinearGradient(0, y, 0, y + h);
      gradient.addColorStop(0, 'rgba(255,255,255,0)');
      gradient.addColorStop(0.5, 'rgba(255,255,255,0.08)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, y, size, h);
    }
    ctx.globalCompositeOperation = 'source-over';

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 4);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    this.textures.set('brushedMetal', texture);

    // Generate roughness map (inverted - brighter = rougher)
    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const roughCtx = roughCanvas.getContext('2d')!;
    roughCtx.drawImage(canvas, 0, 0);
    const roughData = roughCtx.getImageData(0, 0, size, size);
    const roughPixels = roughData.data;
    for (let i = 0; i < roughPixels.length; i += 4) {
      const lum = 0.299 * roughPixels[i] + 0.587 * roughPixels[i + 1] + 0.114 * roughPixels[i + 2];
      const inverted = 255 - lum;
      const val = Math.max(30, Math.min(180, inverted * 0.6 + 40));
      roughPixels[i] = roughPixels[i + 1] = roughPixels[i + 2] = val;
    }
    roughCtx.putImageData(roughData, 0, 0);

    const roughTexture = new THREE.CanvasTexture(roughCanvas);
    roughTexture.wrapS = THREE.RepeatWrapping;
    roughTexture.wrapT = THREE.RepeatWrapping;
    roughTexture.repeat.set(1, 4);
    roughTexture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set('brushedMetalRoughness', roughTexture);

    // Generate bump map
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bumpCtx = bumpCanvas.getContext('2d')!;
    bumpCtx.fillStyle = '#808080';
    bumpCtx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      const variation = (Math.random() - 0.5) * 12;
      bumpCtx.fillStyle = `rgb(${128 + variation}, ${128 + variation}, ${128 + variation})`;
      bumpCtx.fillRect(0, y, size, 2);
    }
    const bumpTexture = new THREE.CanvasTexture(bumpCanvas);
    bumpTexture.wrapS = THREE.RepeatWrapping;
    bumpTexture.wrapT = THREE.RepeatWrapping;
    bumpTexture.repeat.set(1, 4);
    this.textures.set('brushedMetalBump', bumpTexture);
  }

  private generateChevronTexture(): void {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size * 4; // Vertical strip for repeating
    const ctx = canvas.getContext('2d')!;

    // Transparent background
    ctx.fillStyle = 'rgba(0, 0, 0, 0)';
    ctx.fillRect(0, 0, size, canvas.height);

    const chevronColor = COLOR_PALETTE.chevronGlow;
    const goldColor = COLOR_PALETTE.gold;

    // Draw repeating chevrons pointing downward
    const chevronHeight = 64;
    const chevronWidth = 48;
    const spacing = 16;

    for (let row = 0; row < 8; row++) {
      const y = row * (chevronHeight + spacing) + spacing;
      const x = (size - chevronWidth) / 2;

      // Outer glow
      ctx.shadowColor = `#${chevronColor.toString(16).padStart(6, '0')}`;
      ctx.shadowBlur = 12;

      // Chevron shape (downward pointing)
      ctx.beginPath();
      ctx.moveTo(x + chevronWidth / 2, y);
      ctx.lineTo(x + chevronWidth, y + chevronHeight / 2);
      ctx.lineTo(x + chevronWidth * 0.65, y + chevronHeight / 2);
      ctx.lineTo(x + chevronWidth / 2, y + chevronHeight);
      ctx.lineTo(x + chevronWidth * 0.35, y + chevronHeight / 2);
      ctx.lineTo(x, y + chevronHeight / 2);
      ctx.closePath();

      // Gradient fill
      const grad = ctx.createLinearGradient(0, y, 0, y + chevronHeight);
      grad.addColorStop(0, `rgba(${((chevronColor >> 16) & 255)}, ${((chevronColor >> 8) & 255)}, ${(chevronColor & 255)}, 0.9)`);
      grad.addColorStop(0.5, `rgba(${((goldColor >> 16) & 255)}, ${((goldColor >> 8) & 255)}, ${(goldColor & 255)}, 1.0)`);
      grad.addColorStop(1, `rgba(${((chevronColor >> 16) & 255)}, ${((chevronColor >> 8) & 255)}, ${(chevronColor & 255)}, 0.9)`);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.shadowBlur = 0;
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set('chevron', texture);
  }

  private generateImpactFlashTexture(): void {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const center = size / 2;
    const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
    gradient.addColorStop(0, 'rgba(255, 255, 68, 1)');
    gradient.addColorStop(0.2, 'rgba(255, 235, 59, 0.8)');
    gradient.addColorStop(0.5, 'rgba(0, 255, 213, 0.4)');
    gradient.addColorStop(1, 'rgba(0, 255, 213, 0)');

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set('impactFlash', texture);
  }

  private generateGlowTexture(): void {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const center = size / 2;
    const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
    gradient.addColorStop(0, 'rgba(255, 191, 0, 1)');
    gradient.addColorStop(0.3, 'rgba(255, 191, 0, 0.6)');
    gradient.addColorStop(0.6, 'rgba(255, 51, 0, 0.2)');
    gradient.addColorStop(1, 'rgba(255, 51, 0, 0)');

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set('glow', texture);
  }

  private createAllMaterials(): void {
    this.createBallMaterial();
    this.createShaftMaterials();
    this.createMelodyRodMaterial();
    this.createBeatPegMaterials();
    this.createPitchSlideMaterials();
    this.createImpactMaterials();
  }

  private createBallMaterial(): void {
    const material = new THREE.MeshPhysicalMaterial({
      transmission: 0.95,
      ior: 1.52,
      thickness: 1.5,
      roughness: 0.02,
      metalness: 0.0,
      reflectivity: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.01,
      envMapIntensity: 1.5,
      side: THREE.DoubleSide,
    });
    this.materials.set('ball', material);
  }

  private createShaftMaterials(): void {
    // Main shaft walls
    const shaftWall = new THREE.MeshStandardMaterial({
      color: COLOR_PALETTE.obsidianDark,
      roughness: 0.85,
      metalness: 0.05,
      map: this.textures.get('slateGrid'),
      envMapIntensity: 0.3,
    });
    this.materials.set('shaftWall', shaftWall);

    // Shaft floor/ceiling
    const shaftFloor = new THREE.MeshStandardMaterial({
      color: COLOR_PALETTE.obsidianMid,
      roughness: 0.9,
      metalness: 0.02,
      map: this.textures.get('slateGrid'),
      envMapIntensity: 0.2,
    });
    this.materials.set('shaftFloor', shaftFloor);

    // Accent strips
    const accentStrip = new THREE.MeshStandardMaterial({
      color: COLOR_PALETTE.goldDark,
      roughness: 0.3,
      metalness: 0.7,
      emissive: new THREE.Color(COLOR_PALETTE.goldDark),
      emissiveIntensity: 0.15,
      envMapIntensity: 0.5,
    });
    this.materials.set('accentStrip', accentStrip);
  }

  private createMelodyRodMaterial(): void {
    const baseMaterial = new THREE.MeshStandardMaterial({
      color: COLOR_PALETTE.titanium,
      roughness: OBSTACLE_CONFIG.melodyRod.roughness,
      metalness: OBSTACLE_CONFIG.melodyRod.metalness,
      map: this.textures.get('brushedMetal'),
      roughnessMap: this.textures.get('brushedMetalRoughness'),
      bumpMap: this.textures.get('brushedMetalBump'),
      bumpScale: 0.02,
      envMapIntensity: 1.2,
      emissive: new THREE.Color(COLOR_PALETTE.cyanGold),
      emissiveIntensity: 0,
    });
    this.materials.set('melodyRod', baseMaterial);

    // Impact flash material (additive)
    const impactMaterial = new THREE.MeshBasicMaterial({
      map: this.textures.get('impactFlash'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0,
    });
    this.materials.set('melodyRodImpact', impactMaterial);
  }

  private createBeatPegMaterials(): void {
    // Sphere core
    const sphereMaterial = new THREE.MeshStandardMaterial({
      color: COLOR_PALETTE.obsidianMid,
      roughness: OBSTACLE_CONFIG.beatPeg.roughness,
      metalness: OBSTACLE_CONFIG.beatPeg.metalness,
      emissive: new THREE.Color(COLOR_PALETTE.amber),
      emissiveIntensity: OBSTACLE_CONFIG.beatPeg.emissiveIntensity,
      envMapIntensity: 0.8,
    });
    this.materials.set('beatPegSphere', sphereMaterial);

    // Glowing ring
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: COLOR_PALETTE.amberGlow,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.materials.set('beatPegRing', ringMaterial);

    // Pulse flash
    const pulseMaterial = new THREE.MeshBasicMaterial({
      map: this.textures.get('glow'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0,
    });
    this.materials.set('beatPegPulse', pulseMaterial);

    // Shockwave ring
    const shockwaveMaterial = new THREE.MeshBasicMaterial({
      color: COLOR_PALETTE.subBass,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.materials.set('beatPegShockwave', shockwaveMaterial);
  }

  private createPitchSlideMaterials(): void {
    // Tube material
    const tubeMaterial = new THREE.MeshStandardMaterial({
      color: COLOR_PALETTE.titaniumLight,
      roughness: OBSTACLE_CONFIG.pitchSlide.roughness,
      metalness: OBSTACLE_CONFIG.pitchSlide.metalness,
      map: this.textures.get('brushedMetal'),
      roughnessMap: this.textures.get('brushedMetalRoughness'),
      bumpMap: this.textures.get('brushedMetalBump'),
      bumpScale: 0.015,
      envMapIntensity: 1.0,
      emissive: new THREE.Color(COLOR_PALETTE.chevronGlow),
      emissiveIntensity: OBSTACLE_CONFIG.pitchSlide.emissiveIntensity,
      side: THREE.DoubleSide,
    });
    this.materials.set('pitchSlideTube', tubeMaterial);

    // Chevron texture for directional indicators
    const chevronMaterial = new THREE.MeshBasicMaterial({
      map: this.textures.get('chevron'),
      transparent: true,
      opacity: 0.9,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.materials.set('pitchSlideChevron', chevronMaterial);
  }

  private createImpactMaterials(): void {
    // Generic impact flash for any collision
    const flashMaterial = new THREE.MeshBasicMaterial({
      map: this.textures.get('impactFlash'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0,
    });
    this.materials.set('impactFlash', flashMaterial);
  }

  getMaterial(name: string): THREE.Material | undefined {
    return this.materials.get(name);
  }

  getTexture(name: string): THREE.Texture | undefined {
    return this.textures.get(name);
  }

  updateImpactFlash(materialName: string, intensity: number): void {
    const material = this.materials.get(materialName);
    if (material && 'opacity' in material) {
      (material as THREE.MeshBasicMaterial).opacity = Math.max(0, Math.min(1, intensity));
    }
  }

  updateEmissiveIntensity(materialName: string, intensity: number): void {
    const material = this.materials.get(materialName);
    if (material && 'emissiveIntensity' in material) {
      (material as THREE.MeshStandardMaterial).emissiveIntensity = Math.max(0, intensity);
    }
  }

  dispose(): void {
    this.materials.forEach(m => m.dispose());
    this.textures.forEach(t => t.dispose());
    this.materials.clear();
    this.textures.clear();
  }
}