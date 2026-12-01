import {simulate, type SimFrame, type SimResult} from './physics';
import {lerp, mulberry32} from './rng';
import type {CompConfig, Cue, Obstacle, SimParams, Vec2} from './types';

/**
 * Trajectory-driven level generator.
 * For each musical cue it predicts where the ball will be at cue.time, places the matching
 * obstacle exactly in its path, then re-simulates to confirm the hit lands within TOLERANCE.
 * Because an obstacle cannot change the trajectory before its first contact, previously
 * validated hits stay valid.
 */

const ATTEMPTS = 40;
const LOOKAHEAD_OPTIONS = 6;
const LOOKAHEAD_ATTEMPTS = 16;
const RESCUE_ATTEMPTS = 120;
const BACKTRACK_ROUNDS = 3;
const PATH_MARGIN = 0.12;
const TOLERANCE = 0.06;
const MIN_CUE_GAP = 0.18;
const ROD_RADIUS = 0.13;
const SLIDE_THICKNESS = 0.08;
// Visual gap only; rattling between close obstacles is rejected by the stray-rehit check.
const MIN_CLEARANCE = 0.3;

export function simParamsFrom(cfg: CompConfig): SimParams {
  return {
    fps: cfg.fps,
    substeps: 4,
    durationSec: cfg.durationSec,
    shaftWidth: cfg.physics.shaftWidth,
    ballRadius: cfg.physics.ballRadius,
    gravity: cfg.physics.gravity,
    drag: cfg.physics.drag,
    startX: cfg.physics.startX,
    startY: 0,
    startVx: cfg.physics.startVx,
  };
}

const describe = (cue: Cue) =>
  cue.kind === 'rod' ? `rod ${cue.note}` : cue.kind === 'peg' ? `peg ${cue.drum}` : `slide ${cue.note}/${cue.glide}`;

function samples(o: Obstacle): {p: Vec2; r: number}[] {
  if (o.kind === 'peg') return [{p: o.c, r: o.radius}];
  if (o.kind === 'rod') {
    return Array.from({length: 7}, (_, i) => ({
      p: {x: lerp(o.a.x, o.b.x, i / 6), y: lerp(o.a.y, o.b.y, i / 6)},
      r: o.radius,
    }));
  }
  return o.points.map((p) => ({p, r: o.thickness}));
}

// Wedge traps (gap to the wall narrower than the ball) are caught by the stall check in validation.
function insideShaft(o: Obstacle, half: number) {
  return samples(o).every(({p, r}) => Math.abs(p.x) + r <= half - 0.05);
}

function collides(o: Obstacle, placed: Obstacle[]) {
  const mine = samples(o);
  return placed.some((other) =>
    samples(other).some((b) =>
      mine.some((a) => Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) - a.r - b.r < MIN_CLEARANCE),
    ),
  );
}

function segmentDistance(px: number, py: number, a: Vec2, b: Vec2) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((px - a.x) * dx + (py - a.y) * dy) / l2)) : 0;
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
}

function shapeDistance(o: Obstacle, px: number, py: number) {
  if (o.kind === 'peg') return Math.hypot(px - o.c.x, py - o.c.y) - o.radius;
  if (o.kind === 'rod') return segmentDistance(px, py, o.a, o.b) - o.radius;
  let best = Infinity;
  for (let i = 1; i < o.points.length; i++) best = Math.min(best, segmentDistance(px, py, o.points[i - 1], o.points[i]));
  return best - o.thickness;
}

/**
 * Candidate tests start at a checkpoint just before the cue, so they cannot see the ball's
 * earlier path. An obstacle sitting on that earlier path would be struck ahead of its cue and
 * desynchronize every later hit. Linear interpolation between frames covers the swept path
 * (the ball travels at most ~0.35 units per frame at terminal velocity).
 */
function earlierPathClear(o: Obstacle, trajectory: SimFrame[], untilFrame: number, R: number) {
  const ys = samples(o).map((s) => s.p.y);
  const minY = Math.min(...ys) - 2, maxY = Math.max(...ys) + 2;
  for (let f = 0; f < untilFrame && f < trajectory.length; f++) {
    const [x, y] = trajectory[f];
    if (y < minY || y > maxY) continue;
    const next = trajectory[f + 1] ?? trajectory[f];
    for (let s = 0; s <= 2; s++) {
      const px = lerp(x, next[0], s / 2), py = lerp(y, next[1], s / 2);
      if (shapeDistance(o, px, py) < R + PATH_MARGIN) return false;
    }
  }
  return true;
}

function bezier(p0: Vec2, p1: Vec2, p2: Vec2, t: number): Vec2 {
  const u = 1 - t;
  return {x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y};
}

function buildCandidate(
  cue: Cue, index: number, state: SimFrame, rng: () => number, R: number, half: number, attempt: number,
): Obstacle | null {
  const [px, py, vx, vy] = state;
  const speed = Math.hypot(vx, vy);
  if (speed < 0.5) return null;
  const towardCenter = Math.abs(px) < 0.5 ? (rng() < 0.5 ? -1 : 1) : -Math.sign(px);
  const dir = attempt > 8 && rng() < 0.5 ? -towardCenter : towardCenter;
  const nearWall = Math.abs(px) > half - 1.6;
  const tilt = nearWall ? 0.5 + rng() * 0.4 : 0.15 + rng() * 0.45;

  // Surface normal (obstacle -> ball): faces the incoming ball, tilted to steer it sideways.
  const ux = -vx / speed, uy = -vy / speed;
  let nx = ux * 0.55 + dir * tilt * 0.6;
  let ny = uy * 0.55 + 0.45;
  let len = Math.hypot(nx, ny);
  nx /= len; ny /= len;
  if (nx * ux + ny * uy < 0.45) {
    nx = ux * 0.85 + dir * 0.15 * tilt;
    ny = uy * 0.85;
    len = Math.hypot(nx, ny);
    nx /= len; ny /= len;
  }

  if (cue.kind === 'rod') {
    // A rod needs a minimum slope so the ball can never come to rest on it.
    if (Math.abs(nx) < 0.3) {
      nx = (Math.sign(nx) || dir) * 0.3;
      ny = Math.sign(ny || 1) * Math.sqrt(1 - nx * nx);
    }
    const r = ROD_RADIUS;
    const rodLen = 1.3 + rng() * 1.0;
    const u = (rng() - 0.5) * 0.6 * rodLen;
    const qx = px - nx * (R + r), qy = py - ny * (R + r);
    const tx = ny, ty = -nx;
    return {
      id: `rod-${index}`, kind: 'rod', radius: r, restitution: 0.5, note: cue.note,
      a: {x: qx - tx * (rodLen / 2 + u), y: qy - ty * (rodLen / 2 + u)},
      b: {x: qx + tx * (rodLen / 2 - u), y: qy + ty * (rodLen / 2 - u)},
    };
  }

  if (cue.kind === 'peg') {
    const r = 0.26 + rng() * 0.14;
    return {
      id: `peg-${index}`, kind: 'peg', radius: r, restitution: 0.58, drum: cue.drum,
      c: {x: px - nx * (R + r), y: py - ny * (R + r)},
    };
  }

  // Curved Pitch-Glide Slide: a concave ramp that meets the falling ball at a shallow
  // incidence (about 28 degrees) so it lands and rolls instead of bouncing.
  if (vy > -1) return null;
  const th = SLIDE_THICKNESS;
  const rollDir = Math.abs(vx) > 1 && attempt % 2 === 0 ? Math.sign(vx) : dir;
  const heading = Math.atan2(vy / speed, vx / speed);
  const target = rollDir > 0 ? 0 : -Math.PI;
  let delta = target - heading;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  const a0 = heading + Math.sign(delta) * Math.min(Math.abs(delta), 0.5);
  let d0x = Math.cos(a0), d0y = Math.sin(a0);
  if (d0y > -0.35 || d0x * rollDir <= 0) {
    const l = Math.hypot(0.9, 0.45);
    d0x = (rollDir * 0.9) / l;
    d0y = -0.45 / l;
  }
  const l1 = lerp(0.8, 1.4, rng());
  const l2 = lerp(1.0, 2.2, rng());
  const p0 = {x: 0, y: 0};
  const p1 = {x: d0x * l1, y: d0y * l1};
  const p2 = {x: p1.x + rollDir * l2, y: p1.y - 0.4 * l2};
  const raw = Array.from({length: 28}, (_, i) => bezier(p0, p1, p2, i / 27));

  const t0 = 0.12;
  const c0 = bezier(p0, p1, p2, t0);
  let tx = 2 * (1 - t0) * (p1.x - p0.x) + 2 * t0 * (p2.x - p1.x);
  let ty = 2 * (1 - t0) * (p1.y - p0.y) + 2 * t0 * (p2.y - p1.y);
  const tl = Math.hypot(tx, ty) || 1;
  tx /= tl; ty /= tl;
  let nx0 = -ty, ny0 = tx;
  if (ny0 < 0) { nx0 = -nx0; ny0 = -ny0; }
  const ox = px - (c0.x + nx0 * (R + th));
  const oy = py - (c0.y + ny0 * (R + th));

  return {
    id: `slide-${index}`, kind: 'slide', thickness: th, restitution: 0.05,
    fromNote: cue.note, glideSemitones: cue.glide,
    points: raw.map((p) => ({x: p.x + ox, y: p.y + oy})),
  };
}

function eventTime(test: SimResult, o: Obstacle, horizonEnd: number) {
  if (o.kind === 'slide') {
    const g = test.glides.find((gl) => gl.obstacleId === o.id);
    // The ball must roll for a while and also leave the slide before the next cue.
    return g && g.endTime - g.startTime >= 0.12 && g.endTime < horizonEnd - 0.05 ? g.startTime : undefined;
  }
  return test.hits.find((h) => h.obstacleId === o.id)?.time;
}

/**
 * Off-beat musical hits muddy the music. Rejects any hit on another obstacle after the previous
 * cue (catches the ball clipping an earlier rod on its way to this one) and any re-hit of the
 * candidate itself (rattling) before the window ends.
 */
function strayHits(test: SimResult, candId: string, prevTime: number, hitTime: number, windowEnd: number) {
  return test.hits.some((h) => {
    if (h.kind === 'wall' || h.time >= windowEnd) return false;
    return h.obstacleId === candId ? h.time > hitTime + 0.1 : h.time > prevTime + 0.02;
  });
}

/** Ball must still be moving at the end of the test window (no wedging or resting on a slide). */
function stalls(test: SimResult, fps: number) {
  const tail = test.frames.slice(-Math.round(0.3 * fps));
  return tail.length > 0 && tail.every(([, , vx, vy]) => Math.hypot(vx, vy) < 1.2);
}

const frameAt = (sim: SimResult, frame: number): SimFrame | undefined => sim.frames[frame - sim.frameOffset];

type Accepted = {cand: Obstacle; test: SimResult; time: number};

/** A committed placement, with everything needed to undo it during backtracking. */
type Placement = {k: number; option: Accepted; startFrame: number; trajectoryBefore: SimFrame[]; lastBefore: number};

export type LevelResult = {
  obstacles: Obstacle[];
  warnings: string[];
  /** Index into cfg.cues for every obstacle, in the same order as `obstacles`. */
  cueIndex: number[];
};

export function generateLevel(cfg: CompConfig): LevelResult {
  const params = simParamsFrom(cfg);
  const {fps, durationSec} = cfg;
  const rng = mulberry32(cfg.seed);
  const R = params.ballRadius;
  const half = params.shaftWidth / 2;
  const cues = cfg.cues;
  const obstacles: Obstacle[] = [];
  const warnings: string[] = [];
  const stack: Placement[] = [];
  const pastEnd: number[] = [];
  let lastAccepted = 0;
  // Best-known trajectory with every accepted obstacle, indexed by absolute frame.
  let trajectory = simulate(params, [], durationSec).frames;

  const checkpointFrame = (k: number) => Math.max(0, Math.floor((cues[k].time - 0.15) * fps));
  const horizon = (k: number) =>
    Math.min(durationSec, Math.max(cues[k].time + 1.5, cues[k + 1] ? cues[k + 1].time : 0));
  const windowEnd = (k: number) =>
    Math.min(durationSec, cues[k].time + 0.9, cues[k + 1] ? cues[k + 1].time - 0.06 : Infinity);
  const playable = (k: number) => cues[k].time <= durationSec - 0.3;
  const startFor = (k: number) => {
    const frame = checkpointFrame(k);
    return {frame, state: trajectory[frame]};
  };

  /** Valid obstacles for cue k, simulated from a checkpoint frame/state. */
  function candidatesFor(
    k: number, placed: Obstacle[], start: {frame: number; state: SimFrame}, after: number,
    maxValid: number, attempts: number, reasons?: Record<string, number>, path: SimFrame[] = trajectory,
    windowOverride?: number,
  ): Accepted[] {
    const quietUntil = windowOverride ?? windowEnd(k);
    const until = Math.max(horizon(k), quietUntil);
    const cue = cues[k];
    const base = simulate(params, placed, cue.time, start);
    const state = frameAt(base, Math.round(cue.time * fps)) ?? base.frames[base.frames.length - 1];
    const found: Accepted[] = [];
    const reject = (why: string) => {
      if (reasons) reasons[why] = (reasons[why] ?? 0) + 1;
    };
    for (let attempt = 0; attempt < attempts && found.length < maxValid; attempt++) {
      const cand = buildCandidate(cue, k, state, rng, R, half, attempt);
      if (!cand) { reject('geometry'); continue; }
      if (!insideShaft(cand, half)) { reject('outside-shaft'); continue; }
      if (collides(cand, placed)) { reject('overlaps-obstacle'); continue; }
      if (!earlierPathClear(cand, path, start.frame + 1, R)) { reject('blocks-earlier-path'); continue; }
      const test = simulate(params, [...placed, cand], until, start);
      const t = eventTime(test, cand, horizon(k));
      if (t === undefined) { reject(cand.kind === 'slide' ? 'no-roll' : 'missed'); continue; }
      if (t <= after || Math.abs(t - cue.time) > TOLERANCE) { reject('off-beat'); continue; }
      if (strayHits(test, cand.id, after, t, quietUntil)) { reject('stray-rehit'); continue; }
      if (stalls(test, fps)) { reject('stuck'); continue; }
      found.push({cand, test, time: t});
    }
    return found;
  }

  function commit(k: number, option: Accepted, startFrame: number) {
    stack.push({k, option, startFrame, trajectoryBefore: trajectory, lastBefore: lastAccepted});
    obstacles.push(option.cand);
    lastAccepted = option.time;
    const resumed = simulate(params, obstacles, durationSec, {frame: startFrame, state: trajectory[startFrame]});
    trajectory = trajectory.slice(0, startFrame).concat(resumed.frames);
  }

  function undo(): Placement {
    const p = stack.pop()!;
    obstacles.pop();
    trajectory = p.trajectoryBefore;
    lastAccepted = p.lastBefore;
    return p;
  }

  /** One-cue lookahead: prefer an option that leaves the next playable cue placeable. */
  function choose(k: number, options: Accepted[], startFrame: number): Accepted {
    const next = k + 1;
    if (next >= cues.length || !playable(next)) return options[0];
    const nextFrame = checkpointFrame(next);
    for (const option of options) {
      const nextState = nextFrame >= startFrame ? frameAt(option.test, nextFrame) : undefined;
      if (!nextState) continue;
      const path = trajectory.slice(0, startFrame).concat(option.test.frames);
      const ok = candidatesFor(next, [...obstacles, option.cand], {frame: nextFrame, state: nextState}, option.time, 1, LOOKAHEAD_ATTEMPTS, undefined, path);
      if (ok.length > 0) return option;
    }
    return options[0];
  }

  /**
   * Cue k has no valid obstacle given the current level. Re-place the previous cue with fresh
   * candidates until one leaves cue k placeable. Restores the original placement on failure.
   */
  function backtrack(k: number): Accepted[] {
    const prev = stack[stack.length - 1];
    if (!prev || cues[k].time - cues[prev.k].time > 2.5) return [];
    const original = undo();
    for (let round = 0; round < BACKTRACK_ROUNDS; round++) {
      const alternatives = candidatesFor(original.k, obstacles, {frame: original.startFrame, state: trajectory[original.startFrame]}, lastAccepted, LOOKAHEAD_OPTIONS, ATTEMPTS);
      for (const alt of alternatives) {
        commit(original.k, alt, original.startFrame);
        if (cues[k].time >= lastAccepted + MIN_CUE_GAP) {
          const options = candidatesFor(k, obstacles, startFor(k), lastAccepted, LOOKAHEAD_OPTIONS, ATTEMPTS);
          if (options.length > 0) return options;
        }
        undo();
      }
    }
    commit(original.k, original.option, original.startFrame);
    return [];
  }

  /**
   * A skipped cue leaves a gap no later candidate test covers: the previous obstacle's quiet
   * window used to end at the skipped cue. Re-check the previous placement up to the next
   * playable cue and re-place it if the ball now rattles back into something off the beat.
   */
  function repairAfterSkip(k: number) {
    const prev = stack[stack.length - 1];
    if (!prev) return;
    let nextK = k + 1;
    while (nextK < cues.length && !playable(nextK)) nextK++;
    const quietUntil = Math.min(durationSec, prev.option.time + 1.5, nextK < cues.length ? cues[nextK].time - 0.06 : durationSec);
    if (quietUntil <= prev.option.time + 0.1) return;
    const start = {frame: prev.startFrame, state: prev.trajectoryBefore[prev.startFrame]};
    const check = simulate(params, obstacles, quietUntil, start);
    if (!strayHits(check, prev.option.cand.id, prev.lastBefore, prev.option.time, quietUntil)) return;
    const original = undo();
    const options = candidatesFor(original.k, obstacles, start, lastAccepted, 1, RESCUE_ATTEMPTS, undefined, trajectory, quietUntil);
    commit(original.k, options[0] ?? original.option, original.startFrame);
  }

  cues.forEach((cue, k) => {
    if (!playable(k)) {
      pastEnd.push(k);
      return;
    }
    if (cue.time < lastAccepted + MIN_CUE_GAP) {
      warnings.push(`Cue #${k} (${describe(cue)}) is too close to the previous hit - skipped`);
      repairAfterSkip(k);
      return;
    }
    const reasons: Record<string, number> = {};
    let options = candidatesFor(k, obstacles, startFor(k), lastAccepted, LOOKAHEAD_OPTIONS, ATTEMPTS, reasons);
    if (options.length === 0) options = candidatesFor(k, obstacles, startFor(k), lastAccepted, LOOKAHEAD_OPTIONS, RESCUE_ATTEMPTS, reasons);
    if (options.length === 0) options = backtrack(k);
    if (options.length === 0) {
      const why = Object.entries(reasons).map(([r, n]) => `${r}:${n}`).join(' ');
      warnings.push(`Cue #${k} (${describe(cue)}) at ${cue.time}s could not be placed - skipped [${why}]`);
      repairAfterSkip(k);
      return;
    }
    const startFrame = checkpointFrame(k);
    commit(k, choose(k, options, startFrame), startFrame);
  });

  if (pastEnd.length > 0) {
    warnings.push(`${pastEnd.length} cue(s) from #${pastEnd[0]} at ${cues[pastEnd[0]].time}s are within 0.3s of or past the video end (${durationSec}s) - skipped. Shorten the pattern or raise durationSec.`);
  }
  return {obstacles, warnings, cueIndex: stack.map((p) => p.k)};
}

/**
 * Final full-length check: every placed obstacle must sound exactly once, on its cue.
 * Anything else (late rattles, the ball clipping an old rod after a skipped cue) is reported.
 */
export function validateHits(sim: SimResult, cfg: CompConfig, level: LevelResult): string[] {
  const warnings: string[] = [];
  const cueOf = new Map(level.obstacles.map((o, i) => [o.id, cfg.cues[level.cueIndex[i]]]));
  const seen = new Set<string>();
  for (const h of sim.hits) {
    if (h.kind === 'wall') continue;
    const cue = cueOf.get(h.obstacleId);
    if (!cue) continue;
    if (seen.has(h.obstacleId) || Math.abs(h.time - cue.time) > TOLERANCE + 0.01) {
      warnings.push(`Unscheduled hit on ${h.obstacleId} at ${h.time.toFixed(3)}s (cue at ${cue.time}s) - adds an off-pattern sound`);
    }
    seen.add(h.obstacleId);
  }
  for (const o of level.obstacles) {
    if (o.kind !== 'slide' && !seen.has(o.id)) warnings.push(`${o.id} was placed but never hit in the final simulation`);
    if (o.kind === 'slide' && !sim.glides.some((g) => g.obstacleId === o.id)) warnings.push(`${o.id} was placed but the ball never rolled on it`);
  }
  return warnings;
}

export function detectStalls(frames: SimFrame[], fps: number): string[] {
  const warnings: string[] = [];
  let slow = 0;
  frames.forEach(([, , vx, vy], i) => {
    slow = Math.hypot(vx, vy) < 0.25 ? slow + 1 : 0;
    if (slow === fps) warnings.push(`Ball looks stuck around ${(i / fps).toFixed(2)}s`);
  });
  return warnings;
}
