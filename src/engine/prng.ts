/**
 * Seeded PRNG for deterministic simulation
 * Mulberry32 - fast, good distribution, reproducible
 */
export class SeededPRNG {
  private state: number;

  constructor(seed: number = 0xC0FFEE) {
    this.state = seed >>> 0;
  }

  /** Returns float in [0, 1) */
  next(): number {
    this.state = (this.state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns integer in [min, max] inclusive */
  nextInt(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Returns float in [min, max) */
  nextFloat(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns random element from array */
  nextChoice<T>(arr: T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Get current state for serialization */
  getState(): number {
    return this.state;
  }

  /** Set state for restoration */
  setState(state: number): void {
    this.state = state >>> 0;
  }

  /** Create a forked PRNG with a derived seed */
  fork(salt: number = 0): SeededPRNG {
    return new SeededPRNG((this.state + salt * 0x9E3779B9) >>> 0);
  }
}

/** Global seeded PRNG instance */
export const globalPRNG = new SeededPRNG(0xC0FFEE);

/** Create a new PRNG with a specific seed */
export function createPRNG(seed: number): SeededPRNG {
  return new SeededPRNG(seed);
}