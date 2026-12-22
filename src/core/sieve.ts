import { BALANCE } from './balance';

export type Shake = 'slow' | 'good' | 'hard';

export function shakeOf(speed: number): Shake {
  const { goodMin, goodMax } = BALANCE.sieve;
  return speed < goodMin ? 'slow' : speed > goodMax ? 'hard' : 'good';
}

export interface Shaken {
  /** Travel that counts towards sifting, sieve widths. */
  travel: number;
  /** Travel that threw dust off, sieve widths. */
  spill: number;
}

/**
 * Turns the sieve's sideways position (sieve widths) into sifting. Speed is a
 * running average, so the moment of turning round does not count as stopping and one
 * jumpy sample does not count as shaking too hard.
 */
export class SieveTracker {
  private x = 0;
  private t = 0;
  private avg = 0;
  private held = false;

  start(x: number, t: number): void {
    this.x = x;
    this.t = t;
    this.avg = 0;
    this.held = true;
  }

  move(x: number, t: number): Shaken {
    if (!this.held) return { travel: 0, spill: 0 };
    const dt = t - this.t;
    // samples with the same timestamp are measured together with the next one
    if (dt <= 0) return { travel: 0, spill: 0 };
    const d = Math.abs(x - this.x);
    this.avg = this.blend((d / dt) * 1000, dt);
    this.x = x;
    this.t = t;
    const { slowFactor, hardFactor } = BALANCE.sieve;
    const how = shakeOf(this.avg);
    return { travel: d * (how === 'good' ? 1 : how === 'slow' ? slowFactor : hardFactor), spill: how === 'hard' ? d : 0 };
  }

  /** Average speed right now, sieve widths per second. It dies down while nothing moves. */
  speed(t: number): number {
    if (!this.held) return 0;
    const still = t - this.t;
    return still > 30 ? this.avg * Math.exp(-(still - 30) / BALANCE.sieve.smoothMs) : this.avg;
  }

  end(): void {
    this.held = false;
    this.avg = 0;
  }

  private blend(now: number, dt: number): number {
    return this.avg + (now - this.avg) * (1 - Math.exp(-dt / BALANCE.sieve.smoothMs));
  }
}

export function sieveDone(progress: number): boolean {
  return progress + 1e-9 >= BALANCE.sieve.travel;
}

/** Share of the metal gone with the dust that flew off. */
export function sieveLoss(spill: number): number {
  return Math.min(BALANCE.sieve.maxLoss, spill * BALANCE.sieve.spillPerWidth);
}
