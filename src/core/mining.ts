import { BALANCE } from './balance';
import { ceilingFromTaps, gradeOf } from './score';
import type { Grade } from './balance';

/**
 * One mining attempt. Taps are timestamps (ms, monotonic clock). The attempt
 * starts on its first counted press; Extract unlocks minAttemptMs later.
 * At time t only taps in (t - windowMs, t] are live.
 */
export class MiningWindow {
  private taps: number[] = [];
  private head = 0;
  private firstAt: number | null = null;

  get started(): boolean {
    return this.firstAt !== null;
  }

  get startedAt(): number | null {
    return this.firstAt;
  }

  /** Count one physical press on the rock at time t. */
  tap(t: number): void {
    if (this.firstAt === null) this.firstAt = t;
    // Timestamps are monotonic in practice; keep the queue sorted regardless.
    const last = this.taps[this.taps.length - 1];
    if (last !== undefined && t < last) {
      this.taps.push(t);
      this.taps.sort((a, b) => a - b);
    } else {
      this.taps.push(t);
    }
  }

  /** Drop taps at or before t - windowMs. */
  prune(t: number): void {
    const cutoff = t - BALANCE.mining.windowMs;
    while (this.head < this.taps.length && (this.taps[this.head] as number) <= cutoff) this.head++;
    if (this.head > 256 && this.head * 2 > this.taps.length) {
      this.taps = this.taps.slice(this.head);
      this.head = 0;
    }
  }

  live(t: number): number {
    this.prune(t);
    let n = 0;
    for (let i = this.head; i < this.taps.length; i++) if ((this.taps[i] as number) <= t) n++;
    return n;
  }

  /** When Extract becomes available, or null before the first press. */
  readyAt(): number | null {
    return this.firstAt === null ? null : this.firstAt + BALANCE.mining.minAttemptMs;
  }

  msUntilReady(t: number): number | null {
    const r = this.readyAt();
    return r === null ? null : Math.max(0, r - t);
  }

  canExtract(t: number): { ok: true; live: number } | { ok: false; reason: 'not-started' | 'too-early' | 'empty' } {
    const ready = this.readyAt();
    if (ready === null) return { ok: false, reason: 'not-started' };
    if (t < ready) return { ok: false, reason: 'too-early' };
    const live = this.live(t);
    if (live < 1) return { ok: false, reason: 'empty' };
    return { ok: true, live };
  }

  /** Forget everything: after an extraction, on leaving Mine, or when the page hides. */
  clear(): void {
    this.taps = [];
    this.head = 0;
    this.firstAt = null;
  }

  snapshot(t: number, fullMeterTaps: number = BALANCE.mining.fullMeterTaps): MiningSnapshot {
    const live = this.live(t);
    const ceiling = ceilingFromTaps(live, fullMeterTaps);
    return {
      started: this.started,
      live,
      ceiling,
      grade: gradeOf(ceiling),
      meter: Math.min(1, live / fullMeterTaps),
      msUntilReady: this.msUntilReady(t),
    };
  }
}

export interface MiningSnapshot {
  started: boolean;
  live: number;
  ceiling: number;
  grade: Grade;
  meter: number;
  msUntilReady: number | null;
}
