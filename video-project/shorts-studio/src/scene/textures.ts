import {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {mulberry32} from '../engine/rng';
import type {Palette} from '../engine/types';

type Draw = (ctx: CanvasRenderingContext2D, size: number, rnd: () => number) => void;

function canvasTexture(size: number, seed: number, draw: Draw): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  draw(ctx, size, mulberry32(seed));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

const jitter = (hex: string, rnd: () => number, amount: number) =>
  new THREE.Color(hex).offsetHSL(0, 0, (rnd() - 0.5) * amount).getStyle();

const drawShaft = (base: string, accent: string): Draw => (ctx, size, rnd) => {
  const cells = 6;
  const cell = size / cells;
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      ctx.fillStyle = jitter(base, rnd, 0.06);
      ctx.fillRect(i * cell, j * cell, cell, cell);
    }
  }
  ctx.globalAlpha = 0.08;
  for (let n = 0; n < 900; n++) {
    ctx.strokeStyle = rnd() < 0.5 ? '#ffffff' : '#000000';
    ctx.lineWidth = rnd() * 1.4;
    const x = rnd() * size, y = rnd() * size, l = 4 + rnd() * 30, a = rnd() * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= cells; i++) {
    ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(size, i * cell); ctx.stroke();
  }
  ctx.fillStyle = accent;
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      if (rnd() < 0.18) {
        ctx.globalAlpha = 0.35 + rnd() * 0.4;
        ctx.fillRect(i * cell + cell * 0.12, j * cell + cell * 0.45, cell * 0.76, 3);
      }
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(i * cell + 8, j * cell + 8, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
};

const drawBrushedMetal = (tint: string): Draw => (ctx, size, rnd) => {
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    ctx.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${rnd() * 0.12})` : `rgba(0,0,0,${rnd() * 0.18})`;
    ctx.fillRect(0, y, size, 1);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  for (let k = 0; k < 6; k++) ctx.fillRect(0, (k + 0.5) * (size / 6), size, 2);
};

const drawHex = (color: string): Draw => (ctx, size, rnd) => {
  ctx.fillStyle = new THREE.Color(color).multiplyScalar(0.35).getStyle();
  ctx.fillRect(0, 0, size, size);
  const r = size / 12;
  const h = Math.sqrt(3) * r;
  for (let row = -1; row < size / h + 1; row++) {
    for (let col = -1; col < size / (r * 1.5) + 1; col++) {
      const cx = col * r * 1.5;
      const cy = row * h + (col % 2 ? h / 2 : 0);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        const x = cx + Math.cos(a) * r * 0.9, y = cy + Math.sin(a) * r * 0.9;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = jitter(color, rnd, 0.2);
      ctx.fill();
    }
  }
};

const drawChevrons = (color: string): Draw => (ctx, size, rnd) => {
  ctx.fillStyle = new THREE.Color(color).multiplyScalar(0.25).getStyle();
  ctx.fillRect(0, 0, size, size);
  const step = size / 8;
  ctx.lineWidth = step * 0.28;
  for (let i = -1; i < 10; i++) {
    ctx.strokeStyle = jitter(color, rnd, 0.15);
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step + step * 0.6, size / 2);
    ctx.lineTo(i * step, size);
    ctx.stroke();
  }
};

export type SceneTextures = {
  shaft: THREE.CanvasTexture;
  metal: THREE.CanvasTexture;
  peg: THREE.CanvasTexture;
  slide: THREE.CanvasTexture;
};

export function useSceneTextures(seed: number, palette: Palette): SceneTextures {
  const textures = useMemo<SceneTextures>(
    () => ({
      shaft: canvasTexture(1024, seed + 1, drawShaft(palette.wall, palette.wallAccent)),
      metal: canvasTexture(256, seed + 2, drawBrushedMetal(palette.rod)),
      peg: canvasTexture(256, seed + 3, drawHex(palette.peg)),
      slide: canvasTexture(256, seed + 4, drawChevrons(palette.slide)),
    }),
    [seed, palette],
  );
  useEffect(() => () => Object.values(textures).forEach((t) => t.dispose()), [textures]);
  return textures;
}
