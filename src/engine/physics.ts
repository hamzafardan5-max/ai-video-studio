/**
 * Deterministic physics simulation for the musical shorts pipeline
 * Precomputes complete trajectory, collisions, and events before rendering
 */

import { SeededPRNG, createPRNG } from './prng';
import {
  FIXED_DT,
  FRAME_COUNT,
  BALL_CONFIG,
  PHYSICS_CONFIG,
  OBSTACLE_CONFIG,
  COLOR_PALETTE,
  PhysicsEvent,
  SimulationState,
} from './config';

export interface Obstacle {
  id: string;
  type: 'melody_rod' | 'beat_peg' | 'pitch_slide';
  position: { x: number; y: number; z: number };
  rotation?: { x: number; y: number; z: number };
  data: Record<string, unknown>;
  bounds: {
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
  };
}

export interface TrajectoryData {
  positions: Float32Array; // [frame * 3]
  velocities: Float32Array; // [frame * 3]
  events: PhysicsEvent[];
  obstacles: Obstacle[];
  slideCurves: THREE.CatmullRomCurve3[];
  frameCount: number;
}

declare const THREE: any; // Will be imported properly in actual usage

export class PhysicsEngine {
  private prng: SeededPRNG;
  private trajectory: TrajectoryData | null = null;
  private currentFrame: number = 0;
  private slideCurves: any[] = []; // THREE.CatmullRomCurve3[]

  constructor(seed: number = 0xC0FFEE) {
    this.prng = createPRNG(seed);
  }

  /** Generate complete deterministic trajectory */
  generateTrajectory(): TrajectoryData {
    const frameCount = FRAME_COUNT;
    const positions = new Float32Array(frameCount * 3);
    const velocities = new Float32Array(frameCount * 3);
    const events: PhysicsEvent[] = [];
    const obstacles: Obstacle[] = [];

    // Initial state
    let posX = BALL_CONFIG.initialX;
    let posY = BALL_CONFIG.initialY;
    let posZ = BALL_CONFIG.initialZ;
    let velX = 0;
    let velY = 0;
    let velZ = 0;

    // Generate obstacles first (deterministic placement)
    this.generateObstacles(obstacles);
    this.generateSlideCurves(obstacles);

    // Simulate frame by frame
    for (let frame = 0; frame < frameCount; frame++) {
      // Store current state
      positions[frame * 3] = posX;
      positions[frame * 3 + 1] = posY;
      positions[frame * 3 + 2] = posZ;
      velocities[frame * 3] = velX;
      velocities[frame * 3 + 1] = velY;
      velocities[frame * 3 + 2] = velZ;

      // Physics step
      const { newPosX, newPosY, newPosZ, newVelX, newVelY, newVelZ, frameEvents } = this.stepPhysics(
        frame, posX, posY, posZ, velX, velY, velZ, obstacles
      );

      posX = newPosX;
      posY = newPosY;
      posZ = newPosZ;
      velX = newVelX;
      velY = newVelY;
      velZ = newVelZ;

      events.push(...frameEvents);
    }

    this.trajectory = {
      positions,
      velocities,
      events,
      obstacles,
      slideCurves: this.slideCurves,
      frameCount,
    };

    return this.trajectory;
  }

  private generateObstacles(obstacles: Obstacle[]): void {
    const rodPrng = this.prng.fork(1);
    const pegPrng = this.prng.fork(2);
    const slidePrng = this.prng.fork(3);

    // Melody Rods - 8 rods forming a spiral descent path
    const rodCount = 8;
    for (let i = 0; i < rodCount; i++) {
      const angle = (i / rodCount) * Math.PI * 4 + Math.PI * 0.5;
      const radius = 2.5 + (i / rodCount) * 1.5;
      const y = BALL_CONFIG.initialY - 2 - i * 2.2;

      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      // Melody note for this rod (Interstellar theme: A-minor arpeggio)
      const melodyNotes = ['A4', 'E5', 'B4', 'C5', 'A4', 'E5', 'B4', 'C5'];
      const octaveShift = Math.floor(i / 4);
      const note = melodyNotes[i % melodyNotes.length].replace(/\d/, (d) => String(parseInt(d) + octaveShift));

      obstacles.push({
        id: `melody_rod_${i}`,
        type: 'melody_rod',
        position: { x, y, z },
        data: {
          note,
          velocity: 0.7 + (i / rodCount) * 0.3,
          index: i,
        },
        bounds: this.computeRodBounds(x, y, z),
      });
    }

    // Beat Pegs - 12 pegs for rhythm section
    const pegCount = 12;
    const pegTypes = ['kick', 'snare', 'hat', 'kick', 'snare', 'hat', 'kick', 'snare', 'hat', 'kick', 'snare', 'hat'];
    for (let i = 0; i < pegCount; i++) {
      const y = BALL_CONFIG.initialY - 4 - i * 1.5;
      const angle = (i * 2.3) % (Math.PI * 2);
      const radius = 1.8 + Math.sin(i * 1.7) * 0.8;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      obstacles.push({
        id: `beat_peg_${i}`,
        type: 'beat_peg',
        position: { x, y, z },
        data: {
          type: pegTypes[i],
          velocity: 0.8 + (i / pegCount) * 0.4,
          index: i,
        },
        bounds: this.computePegBounds(x, y, z),
      });
    }

    // Pitch-Glide Slides - 3 sweeping curved slides
    const slideConfigs = [
      { startY: 12, endY: 4, startX: -3, endX: 2, startZ: 1, endZ: -2, notes: ['C5', 'D5', 'E5', 'F5', 'G5'] },
      { startY: 2, endY: -6, startX: 2, endX: -3, startZ: -2, endZ: 1, notes: ['G5', 'A5', 'B5', 'C6', 'D6'] },
      { startY: -8, endY: -18, startX: -2, endX: 1, startZ: 2, endZ: -1, notes: ['D6', 'E6', 'F#6', 'G6', 'A6'] },
    ];

    for (let i = 0; i < 3; i++) {
      const config = slideConfigs[i];
      const midY = (config.startY + config.endY) / 2;
      const midX = (config.startX + config.endX) / 2 + Math.sin(i * 2.1) * 1.5;
      const midZ = (config.startZ + config.endZ) / 2 + Math.cos(i * 1.7) * 1.5;

      obstacles.push({
        id: `pitch_slide_${i}`,
        type: 'pitch_slide',
        position: { x: midX, y: midY, z: midZ },
        data: {
          start: { x: config.startX, y: config.startY, z: config.startZ },
          end: { x: config.endX, y: config.endY, z: config.endZ },
          mid: { x: midX, y: midY, z: midZ },
          notes: config.notes,
          index: i,
        },
        bounds: this.computeSlideBounds(config),
      });
    }
  }

  private computeRodBounds(x: number, y: number, z: number) {
    const r = OBSTACLE_CONFIG.melodyRod.radius + BALL_CONFIG.radius;
    const h = OBSTACLE_CONFIG.melodyRod.height / 2 + BALL_CONFIG.radius;
    return {
      min: { x: x - r, y: y - h, z: z - r },
      max: { x: x + r, y: y + h, z: z + r },
    };
  }

  private computePegBounds(x: number, y: number, z: number) {
    const r = OBSTACLE_CONFIG.beatPeg.ringRadius + BALL_CONFIG.radius;
    return {
      min: { x: x - r, y: y - r, z: z - r },
      max: { x: x + r, y: y + r, z: z + r },
    };
  }

  private computeSlideBounds(config: any) {
    const r = OBSTACLE_CONFIG.pitchSlide.tubeRadius + BALL_CONFIG.radius;
    const minX = Math.min(config.startX, config.mid.x, config.endX) - r;
    const maxX = Math.max(config.startX, config.mid.x, config.endX) + r;
    const minY = Math.min(config.startY, config.mid.y, config.endY) - r;
    const maxY = Math.max(config.startY, config.mid.y, config.endY) + r;
    const minZ = Math.min(config.startZ, config.mid.z, config.endZ) - r;
    const maxZ = Math.max(config.startZ, config.mid.z, config.endZ) + r;
    return {
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
    };
  }

  private generateSlideCurves(obstacles: Obstacle[]): void {
    // We need THREE here - will be properly imported in actual usage
    // For now, store curve data for later THREE.CatmullRomCurve3 creation
    this.slideCurves = obstacles
      .filter(o => o.type === 'pitch_slide')
      .map(o => ({
        points: [
          new THREE.Vector3(o.data.start.x, o.data.start.y, o.data.start.z),
          new THREE.Vector3(o.data.mid.x, o.data.mid.y, o.data.mid.z),
          new THREE.Vector3(o.data.end.x, o.data.end.y, o.data.end.z),
        ],
        notes: o.data.notes,
        index: o.data.index,
      }));
  }

  private stepPhysics(
    frame: number,
    posX: number, posY: number, posZ: number,
    velX: number, velY: number, velZ: number,
    obstacles: Obstacle[]
  ): { newPosX: number; newPosY: number; newPosZ: number; newVelX: number; newVelY: number; newVelZ: number; frameEvents: PhysicsEvent[] } {
    const frameEvents: PhysicsEvent[] = [];
    let onSlide = false;
    let slideProgress = 0;
    let currentSlideIndex = -1;

    // Check for slide interaction first
    for (const obs of obstacles) {
      if (obs.type === 'pitch_slide') {
        const slideResult = this.checkSlideCollision(posX, posY, posZ, velX, velY, velZ, obs);
        if (slideResult.onSlide) {
          onSlide = true;
          slideProgress = slideResult.progress;
          currentSlideIndex = obs.data.index as number;
          velX = slideResult.velX;
          velY = slideResult.velY;
          velZ = slideResult.velZ;

          // Generate slide note events based on progress
          const noteIndex = Math.floor(slideProgress * (obs.data.notes as string[]).length);
          if (noteIndex < (obs.data.notes as string[]).length && frame % 3 === 0) {
            frameEvents.push({
              frame,
              time: frame * FIXED_DT,
              type: 'slide_note',
              position: { x: posX, y: posY, z: posZ },
              data: {
                note: (obs.data.notes as string[])[noteIndex],
                progress: slideProgress,
                slideIndex: currentSlideIndex,
              },
            });
          }

          if (slideResult.exiting) {
            frameEvents.push({
              frame,
              time: frame * FIXED_DT,
              type: 'pitch_slide_exit',
              position: { x: posX, y: posY, z: posZ },
              data: { slideIndex: currentSlideIndex },
            });
          }
          break;
        }
      }
    }

    if (!onSlide) {
      // Apply gravity
      velY += PHYSICS_CONFIG.gravity * FIXED_DT;

      // Apply air drag
      const speed = Math.sqrt(velX * velX + velY * velY + velZ * velZ);
      if (speed > 0) {
        const dragFactor = 1 - PHYSICS_CONFIG.airDrag * FIXED_DT * speed;
        velX *= dragFactor;
        velY *= dragFactor;
        velZ *= dragFactor;
      }

      // Clamp max speed
      const maxSpeed = PHYSICS_CONFIG.maxSpeed;
      const currentSpeed = Math.sqrt(velX * velX + velY * velY + velZ * velZ);
      if (currentSpeed > maxSpeed) {
        const factor = maxSpeed / currentSpeed;
        velX *= factor;
        velY *= factor;
        velZ *= factor;
      }

      // Check collisions with melody rods and beat pegs
      for (const obs of obstacles) {
        if (obs.type === 'melody_rod') {
          const collision = this.checkRodCollision(posX, posY, posZ, velX, velY, velZ, obs);
          if (collision.hit) {
            velX = collision.velX;
            velY = collision.velY;
            velZ = collision.velZ;
            posX = collision.posX;
            posY = collision.posY;
            posZ = collision.posZ;
            frameEvents.push({
              frame,
              time: frame * FIXED_DT,
              type: 'melody_rod',
              position: { x: posX, y: posY, z: posZ },
              data: { ...obs.data, impactVelocity: collision.impactSpeed },
            });
          }
        } else if (obs.type === 'beat_peg') {
          const collision = this.checkPegCollision(posX, posY, posZ, velX, velY, velZ, obs);
          if (collision.hit) {
            velX = collision.velX;
            velY = collision.velY;
            velZ = collision.velZ;
            posX = collision.posX;
            posY = collision.posY;
            posZ = collision.posZ;
            frameEvents.push({
              frame,
              time: frame * FIXED_DT,
              type: 'beat_peg',
              position: { x: posX, y: posY, z: posZ },
              data: { ...obs.data, impactVelocity: collision.impactSpeed },
            });
          }
        }
      }

      // Check for slide entry
      for (const obs of obstacles) {
        if (obs.type === 'pitch_slide') {
          const entry = this.checkSlideEntry(posX, posY, posZ, velX, velY, velZ, obs);
          if (entry) {
            onSlide = true;
            slideProgress = 0;
            currentSlideIndex = obs.data.index as number;
            velX = entry.velX;
            velY = entry.velY;
            velZ = entry.velZ;
            frameEvents.push({
              frame,
              time: frame * FIXED_DT,
              type: 'pitch_slide_enter',
              position: { x: posX, y: posY, z: posZ },
              data: { slideIndex: currentSlideIndex },
            });
            break;
          }
        }
      }
    }

    // Integrate position
    const newPosX = posX + velX * FIXED_DT;
    const newPosY = posY + velY * FIXED_DT;
    const newPosZ = posZ + velZ * FIXED_DT;

    // Floor collision
    let finalPosY = newPosY;
    let finalVelY = velY;
    const floorY = -20 + BALL_CONFIG.radius;
    if (finalPosY <= floorY && !onSlide) {
      finalPosY = floorY;
      finalVelY = -velY * PHYSICS_CONFIG.bounceDamping;
      if (Math.abs(finalVelY) < 0.5) finalVelY = 0;
    }

    return {
      newPosX,
      newPosY: finalPosY,
      newPosZ,
      newVelX: velX,
      newVelY: finalVelY,
      newVelZ: velZ,
      frameEvents,
    };
  }

  private checkRodCollision(
    posX: number, posY: number, posZ: number,
    velX: number, velY: number, velZ: number,
    obs: Obstacle
  ): { hit: boolean; posX: number; posY: number; posZ: number; velX: number; velY: number; velZ: number; impactSpeed: number } {
    const rodRadius = OBSTACLE_CONFIG.melodyRod.radius + BALL_CONFIG.radius;
    const rodHalfHeight = OBSTACLE_CONFIG.melodyRod.height / 2 + BALL_CONFIG.radius;

    const dx = posX - obs.position.x;
    const dz = posZ - obs.position.z;
    const distSq = dx * dx + dz * dz;
    const dy = posY - obs.position.y;

    if (distSq < rodRadius * rodRadius && Math.abs(dy) < rodHalfHeight) {
      // Collision - reflect velocity
      const dist = Math.sqrt(distSq) || 0.001;
      const nx = dx / dist;
      const nz = dz / dist;

      const impactSpeed = Math.sqrt(velX * velX + velY * velY + velZ * velZ);
      const dot = velX * nx + velZ * nz;
      if (dot < 0) {
        velX -= 2 * dot * nx * PHYSICS_CONFIG.bounceDamping;
        velZ -= 2 * dot * nz * PHYSICS_CONFIG.bounceDamping;
        velY *= 0.95; // Slight vertical damping
      }

      // Push out
      const push = rodRadius - dist;
      posX += nx * push * 1.01;
      posZ += nz * push * 1.01;

      return { hit: true, posX, posY, posZ, velX, velY, velZ, impactSpeed };
    }
    return { hit: false, posX, posY, posZ, velX, velY, velZ, impactSpeed: 0 };
  }

  private checkPegCollision(
    posX: number, posY: number, posZ: number,
    velX: number, velY: number, velZ: number,
    obs: Obstacle
  ): { hit: boolean; posX: number; posY: number; posZ: number; velX: number; velY: number; velZ: number; impactSpeed: number } {
    const pegRadius = OBSTACLE_CONFIG.beatPeg.ringRadius + BALL_CONFIG.radius;

    const dx = posX - obs.position.x;
    const dy = posY - obs.position.y;
    const dz = posZ - obs.position.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq < pegRadius * pegRadius) {
      const dist = Math.sqrt(distSq) || 0.001;
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;

      const impactSpeed = Math.sqrt(velX * velX + velY * velY + velZ * velZ);
      const dot = velX * nx + velY * ny + velZ * nz;
      if (dot < 0) {
        const bounce = PHYSICS_CONFIG.bounceDamping * 1.1; // Pegs are bouncier
        velX -= 2 * dot * nx * bounce;
        velY -= 2 * dot * ny * bounce;
        velZ -= 2 * dot * nz * bounce;
      }

      const push = pegRadius - dist;
      posX += nx * push * 1.01;
      posY += ny * push * 1.01;
      posZ += nz * push * 1.01;

      return { hit: true, posX, posY, posZ, velX, velY, velZ, impactSpeed };
    }
    return { hit: false, posX, posY, posZ, velX, velY, velZ, impactSpeed: 0 };
  }

  private checkSlideEntry(
    posX: number, posY: number, posZ: number,
    velX: number, velY: number, velZ: number,
    obs: Obstacle
  ): { velX: number; velY: number; velZ: number } | null {
    const tubeRadius = OBSTACLE_CONFIG.pitchSlide.tubeRadius + BALL_CONFIG.radius;
    const start = obs.data.start as { x: number; y: number; z: number };

    const dx = posX - start.x;
    const dy = posY - start.y;
    const dz = posZ - start.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq < tubeRadius * tubeRadius && velY < -1) {
      // Enter slide - align velocity with curve tangent
      const curve = this.slideCurves[obs.data.index as number];
      if (curve) {
        const tangent = new THREE.Vector3();
        curve.points[0].clone().sub(new THREE.Vector3(posX, posY, posZ)).normalize();
        // Get curve tangent at t=0
        const t0 = new THREE.Vector3().copy(curve.points[0]);
        const t1 = new THREE.Vector3().copy(curve.points[1]);
        const dir = new THREE.Vector3().subVectors(t1, t0).normalize();
        const speed = Math.sqrt(velX * velX + velY * velY + velZ * velZ);
        return {
          velX: dir.x * speed * 1.1,
          velY: dir.y * speed * 1.1,
          velZ: dir.z * speed * 1.1,
        };
      }
    }
    return null;
  }

  private checkSlideCollision(
    posX: number, posY: number, posZ: number,
    velX: number, velY: number, velZ: number,
    obs: Obstacle
  ): { onSlide: boolean; progress: number; velX: number; velY: number; velZ: number; exiting: boolean } {
    const curveData = this.slideCurves[obs.data.index as number];
    if (!curveData) return { onSlide: false, progress: 0, velX, velY, velZ, exiting: false };

    // Find closest point on curve
    const curve = new THREE.CatmullRomCurve3(curveData.points);
    const point = new THREE.Vector3(posX, posY, posZ);
    let closestT = 0;
    let closestDist = Infinity;

    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      const curvePoint = curve.getPoint(t);
      const dist = point.distanceTo(curvePoint);
      if (dist < closestDist) {
        closestDist = dist;
        closestT = t;
      }
    }

    const tubeRadius = OBSTACLE_CONFIG.pitchSlide.tubeRadius + BALL_CONFIG.radius;
    if (closestDist < tubeRadius && closestT < 0.98) {
      // On slide - follow curve
      const tangent = curve.getTangent(closestT).normalize();
      const speed = Math.sqrt(velX * velX + velY * velY + velZ * velZ);
      const newSpeed = Math.min(speed + 0.5, PHYSICS_CONFIG.maxSpeed * 1.2); // Accelerate on slide

      // Apply slide friction
      const frictionFactor = 1 - PHYSICS_CONFIG.slideFriction;
      const finalSpeed = newSpeed * frictionFactor;

      return {
        onSlide: true,
        progress: closestT,
        velX: tangent.x * finalSpeed,
        velY: tangent.y * finalSpeed,
        velZ: tangent.z * finalSpeed,
        exiting: false,
      };
    } else if (closestT >= 0.98) {
      // Exiting slide
      const tangent = curve.getTangent(0.98).normalize();
      const speed = Math.sqrt(velX * velX + velY * velY + velZ * velZ);
      return {
        onSlide: true,
        progress: closestT,
        velX: tangent.x * speed,
        velY: tangent.y * speed,
        velZ: tangent.z * speed,
        exiting: true,
      };
    }

    return { onSlide: false, progress: closestT, velX, velY, velZ, exiting: false };
  }

  /** Get precomputed trajectory data */
  getTrajectory(): TrajectoryData | null {
    return this.trajectory;
  }

  /** Get state at specific frame */
  getStateAtFrame(frame: number): SimulationState | null {
    if (!this.trajectory || frame < 0 || frame >= FRAME_COUNT) return null;
    const pos = this.trajectory.positions;
    const vel = this.trajectory.velocities;
    return {
      ballPosition: {
        x: pos[frame * 3],
        y: pos[frame * 3 + 1],
        z: pos[frame * 3 + 2],
      },
      ballVelocity: {
        x: vel[frame * 3],
        y: vel[frame * 3 + 1],
        z: vel[frame * 3 + 2],
      },
      onSlide: false, // Would need to track this
      slideProgress: 0,
      currentSlideIndex: -1,
      frame,
    };
  }

  /** Get events up to a specific frame */
  getEventsUpToFrame(frame: number): PhysicsEvent[] {
    if (!this.trajectory) return [];
    return this.trajectory.events.filter(e => e.frame <= frame);
  }

  /** Get all events */
  getAllEvents(): PhysicsEvent[] {
    return this.trajectory?.events || [];
  }

  /** Get obstacles */
  getObstacles(): Obstacle[] {
    return this.trajectory?.obstacles || [];
  }

  /** Get slide curves for rendering */
  getSlideCurves(): any[] {
    return this.slideCurves;
  }

  reset(): void {
    this.trajectory = null;
    this.currentFrame = 0;
    this.slideCurves = [];
  }
}