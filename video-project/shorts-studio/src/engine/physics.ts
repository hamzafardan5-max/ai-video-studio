import {noteToMidi} from './music';
import type {Glide, Hit, Obstacle, SimParams, SlideObstacle} from './types';

/**
 * Deterministic 2D (XY-plane) ball physics with fixed sub-stepping.
 * Runs in Node at build time only. Remotion never simulates; it reads timeline.json,
 * so any frame can be rendered in any order on any machine with identical results.
 */

export const HIT_MIN_SPEED = 1.5;
const REST_SPEED = 0.9;
const HIT_COOLDOWN = 0.09;
const GLIDE_GAP = 0.08;
const MIN_GLIDE = 0.05;
const WALL_RESTITUTION = 0.55;

type Prepared = {
  o: Obstacle;
  r: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cum: number[];
  total: number;
};

type Closest = {x: number; y: number; s: number};

export type SimFrame = [x: number, y: number, vx: number, vy: number, rot: number, spin: number];

export type SimStart = {frame: number; state: SimFrame};

export type SimResult = {
  /** frames[i] is the state at absolute video frame (frameOffset + i). */
  frameOffset: number;
  frames: SimFrame[];
  hits: Hit[];
  glides: Glide[];
  firstContact: Record<string, number>;
};

function prepare(o: Obstacle): Prepared {
  if (o.kind === 'peg') {
    const r = o.radius;
    return {o, r, minX: o.c.x - r, maxX: o.c.x + r, minY: o.c.y - r, maxY: o.c.y + r, cum: [], total: 0};
  }
  if (o.kind === 'rod') {
    const r = o.radius;
    return {
      o, r,
      minX: Math.min(o.a.x, o.b.x) - r, maxX: Math.max(o.a.x, o.b.x) + r,
      minY: Math.min(o.a.y, o.b.y) - r, maxY: Math.max(o.a.y, o.b.y) + r,
      cum: [], total: 0,
    };
  }
  const r = o.thickness;
  const cum = [0];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  o.points.forEach((p, i) => {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    if (i > 0) {
      const q = o.points[i - 1];
      cum.push(cum[i - 1] + Math.hypot(p.x - q.x, p.y - q.y));
    }
  });
  return {o, r, minX: minX - r, maxX: maxX + r, minY: minY - r, maxY: maxY + r, cum, total: cum[cum.length - 1] || 1};
}

function closestOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number, out: Closest) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  out.x = ax + dx * t;
  out.y = ay + dy * t;
  return t;
}

const scratch: Closest = {x: 0, y: 0, s: 0};

function closestPoint(p: Prepared, px: number, py: number, out: Closest) {
  const o = p.o;
  if (o.kind === 'peg') {
    out.x = o.c.x; out.y = o.c.y; out.s = 0;
    return;
  }
  if (o.kind === 'rod') {
    out.s = closestOnSegment(px, py, o.a.x, o.a.y, o.b.x, o.b.y, out);
    return;
  }
  let best = Infinity;
  for (let i = 1; i < o.points.length; i++) {
    const a = o.points[i - 1], b = o.points[i];
    const t = closestOnSegment(px, py, a.x, a.y, b.x, b.y, scratch);
    const d2 = (px - scratch.x) ** 2 + (py - scratch.y) ** 2;
    if (d2 < best) {
      best = d2;
      out.x = scratch.x;
      out.y = scratch.y;
      out.s = (p.cum[i - 1] + t * (p.cum[i] - p.cum[i - 1])) / p.total;
    }
  }
}

type ActiveGlide = {start: number; end: number; lastS: number; samples: [number, number][]; o: SlideObstacle};

/**
 * Simulates up to `untilSec`. Pass `start` (a frame + state taken from an earlier run with the
 * same obstacles) to resume mid-trajectory; dynamics are identical to a run from t = 0.
 */
export function simulate(params: SimParams, obstacles: Obstacle[], untilSec = params.durationSec, start?: SimStart): SimResult {
  const {fps, substeps, shaftWidth, ballRadius: R, gravity: g} = params;
  const dt = 1 / (fps * substeps);
  const half = shaftWidth / 2;
  const prepared = obstacles.map(prepare);

  const frameOffset = start?.frame ?? 0;
  let [x, y, vx, vy, rot, spin] = start?.state ?? [params.startX, params.startY, params.startVx, 0, 0, 0];
  const frames: SimFrame[] = [[x, y, vx, vy, rot, spin]];
  const hits: Hit[] = [];
  const glides: Glide[] = [];
  const firstContact: Record<string, number> = {};
  const lastHit: Record<string, number> = {};
  const active = new Map<string, ActiveGlide>();
  const c: Closest = {x: 0, y: 0, s: 0};
  const totalFrames = Math.ceil(untilSec * fps);

  const registerHit = (id: string, kind: Hit['kind'], speed: number, t: number, extra: Partial<Hit> = {}) => {
    if (t - (lastHit[id] ?? -Infinity) < HIT_COOLDOWN) return;
    lastHit[id] = t;
    hits.push({obstacleId: id, kind, time: t, frame: Math.round(t * fps), strength: speed, ...extra});
  };

  const finalizeGlide = (id: string, gl: ActiveGlide) => {
    if (gl.end - gl.start >= MIN_GLIDE) {
      const fromMidi = noteToMidi(gl.o.fromNote);
      glides.push({
        obstacleId: id,
        startTime: gl.start,
        endTime: gl.end,
        fromMidi,
        toMidi: fromMidi + gl.o.glideSemitones,
        samples: gl.samples,
      });
    }
    active.delete(id);
  };

  for (let f = frameOffset + 1; f <= totalFrames; f++) {
    for (let s = 0; s < substeps; s++) {
      const t = ((f - 1) * substeps + s + 1) * dt;
      vy -= g * dt;
      // Quadratic air drag gives a terminal velocity of sqrt(g / drag).
      const damp = 1 / (1 + params.drag * Math.hypot(vx, vy) * dt);
      vx *= damp;
      vy *= damp;
      x += vx * dt;
      y += vy * dt;

      if (x - R < -half) {
        x = -half + R;
        if (vx < 0) {
          const sp = -vx;
          vx = sp * WALL_RESTITUTION;
          if (sp > HIT_MIN_SPEED) registerHit('wall-left', 'wall', sp, t);
        }
      } else if (x + R > half) {
        x = half - R;
        if (vx > 0) {
          const sp = vx;
          vx = -sp * WALL_RESTITUTION;
          if (sp > HIT_MIN_SPEED) registerHit('wall-right', 'wall', sp, t);
        }
      }

      for (const p of prepared) {
        if (y + R < p.minY || y - R > p.maxY || x + R < p.minX || x - R > p.maxX) continue;
        closestPoint(p, x, y, c);
        const dx = x - c.x, dy = y - c.y;
        const d2 = dx * dx + dy * dy;
        const minD = R + p.r;
        if (d2 >= minD * minD) continue;

        const d = Math.sqrt(d2);
        const nx = d > 1e-9 ? dx / d : 0;
        const ny = d > 1e-9 ? dy / d : 1;
        x = c.x + nx * minD;
        y = c.y + ny * minD;

        const o = p.o;
        const vn = vx * nx + vy * ny;
        if (vn < 0) {
          const e = -vn > REST_SPEED ? o.restitution : 0;
          vx -= (1 + e) * vn * nx;
          vy -= (1 + e) * vn * ny;
          const tx = -ny, ty = nx;
          const vt = vx * tx + vy * ty;
          const friction = o.kind === 'slide' ? 0.0015 : 0.03;
          vx -= vt * friction * tx;
          vy -= vt * friction * ty;
          if (o.kind === 'rod' && -vn > HIT_MIN_SPEED) registerHit(o.id, 'rod', -vn, t, {note: o.note});
          if (o.kind === 'peg' && -vn > HIT_MIN_SPEED) registerHit(o.id, 'peg', -vn, t, {drum: o.drum});
        }
        if (firstContact[o.id] === undefined) firstContact[o.id] = t;

        if (o.kind === 'slide') {
          const gl = active.get(o.id);
          if (gl && t - gl.end <= GLIDE_GAP) {
            gl.end = t;
            gl.lastS = c.s;
          } else {
            if (gl) finalizeGlide(o.id, gl);
            active.set(o.id, {start: t, end: t, lastS: c.s, samples: [[t, c.s]], o});
          }
        }
        // No-slip rolling: omega_z = (v x n) / R
        spin = (vy * nx - vx * ny) / R;
      }
      rot += spin * dt;
    }

    const tf = f / fps;
    for (const [id, gl] of active) {
      if (tf - gl.end > GLIDE_GAP) finalizeGlide(id, gl);
      else if (gl.end > tf - 1 / fps) gl.samples.push([tf, gl.lastS]);
    }
    frames.push([x, y, vx, vy, rot, spin]);
  }
  for (const [id, gl] of active) finalizeGlide(id, gl);
  glides.sort((a, b) => a.startTime - b.startTime);

  return {frameOffset, frames, hits, glides, firstContact};
}

/** Critically-damped follow camera, computed once so scrubbing is stateless. */
export function computeCamera(frames: SimFrame[], fps: number): number[] {
  const lookAhead = -2.2;
  const k = 1 - Math.exp(-3.5 / fps);
  let cam = frames[0][1] + lookAhead;
  return frames.map(([, y]) => {
    cam += (y + lookAhead - cam) * k;
    cam = Math.min(y + 6.5, Math.max(y - 5, cam));
    return cam;
  });
}
