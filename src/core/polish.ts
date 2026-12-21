import { BALANCE } from './balance';
import type { PolishState } from './types';

export const PADS = [
  { grit: 400, name: 'Coarse' },
  { grit: 1000, name: 'Medium' },
  { grit: 3000, name: 'Fine' },
] as const;

export const PASSES = PADS.length;
export const COVER_W = 32;
export const COVER_H = 32;

export function newPolish(): PolishState {
  return { pad: 0, passes: 0, progress: 0, regressions: 0, coverage: '' };
}

export function isComplete(p: PolishState): boolean {
  return p.passes >= PASSES;
}

/** Rubbing only counts with the pad that matches the next pass. */
export function canRub(p: PolishState): boolean {
  return !isComplete(p) && p.pad === p.passes;
}

/** Overall shine 0..1. Each completed pass is a third. Independent of quality. */
export function shineOf(p: PolishState): number {
  if (isComplete(p)) return 1;
  const partial = canRub(p) ? Math.min(1, p.progress / BALANCE.polish.passWidths) : 0;
  return Math.min(1, (p.passes + partial) / PASSES);
}

/** Progress of the active pass 0..1 (1 when the pass is done and a finer pad is due). */
export function passProgressOf(p: PolishState): number {
  if (isComplete(p)) return 1;
  if (p.pad < p.passes) return 1;
  return Math.min(1, p.progress / BALANCE.polish.passWidths);
}

export function regressionPenalty(nth: number): number {
  return BALANCE.polish.regressionStep * nth;
}

export type PadOutcome =
  | { kind: 'same' }
  | { kind: 'locked' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'advance' }
  | { kind: 'regress'; penalty: number };

export function padOutcome(p: PolishState, idx: number): PadOutcome {
  if (isComplete(p)) return { kind: 'locked' };
  if (idx === p.pad) return { kind: 'same' };
  if (idx < p.pad) return { kind: 'regress', penalty: regressionPenalty(p.regressions + 1) };
  const next = PADS[p.pad + 1];
  if (idx === p.pad + 1 && p.passes > p.pad) return { kind: 'advance' };
  const cur = PADS[p.pad]!;
  if (idx === p.pad + 1) return { kind: 'blocked', reason: `Finish the ${cur.grit} pass first.` };
  return { kind: 'blocked', reason: `No skipping: ${next ? next.grit : cur.grit} comes next.` };
}

export interface Pt {
  x: number;
  y: number;
}

/**
 * Turns pointer samples (native px) into rubbed distance (gem widths). Only
 * movement inside the silhouette counts; jitter below minStep, jumps longer than
 * maxSegment and implausible speeds count for nothing; leaving the gem drops the
 * anchor so re-entry never bridges a gap.
 */
export class RubTracker {
  private anchor: Pt | null = null;
  private anchorT = 0;

  constructor(
    private readonly gemWidthPx: number,
    private readonly inside: (x: number, y: number) => boolean,
  ) {}

  reset(): void {
    this.anchor = null;
  }

  /** Pointer pressed at p (time t). */
  start(p: Pt, t: number): void {
    this.anchor = this.inside(p.x, p.y) ? { ...p } : null;
    this.anchorT = t;
  }

  /**
   * Pointer moved to p while pressed. Returns gem widths rubbed and the sample
   * points (native px) that were inside, for visual coverage.
   */
  move(p: Pt, t: number): { widths: number; samples: Pt[] } {
    const none = { widths: 0, samples: [] as Pt[] };
    const inNow = this.inside(p.x, p.y);
    if (!this.anchor) {
      if (inNow) {
        this.anchor = { ...p };
        this.anchorT = t;
      }
      return none;
    }
    const { minStep, maxSegment, maxSpeed, sampleStep } = BALANCE.polish;
    const dx = p.x - this.anchor.x;
    const dy = p.y - this.anchor.y;
    const len = Math.hypot(dx, dy) / this.gemWidthPx;
    if (len < minStep) {
      if (!inNow) this.anchor = null;
      return none;
    }
    const dt = (t - this.anchorT) / 1000;
    const tooFast = dt > 0 ? len / dt > maxSpeed : len > minStep * 4;
    if (len > maxSegment || tooFast) {
      this.anchor = inNow ? { ...p } : null;
      this.anchorT = t;
      return none;
    }
    const n = Math.max(1, Math.ceil(len / sampleStep));
    let widths = 0;
    const samples: Pt[] = [];
    let prevIn = this.inside(this.anchor.x, this.anchor.y);
    for (let i = 1; i <= n; i++) {
      const x = this.anchor.x + (dx * i) / n;
      const y = this.anchor.y + (dy * i) / n;
      const curIn = this.inside(x, y);
      if (prevIn && curIn) {
        widths += len / n;
        samples.push({ x, y });
      }
      prevIn = curIn;
    }
    this.anchor = inNow ? { ...p } : null;
    this.anchorT = t;
    return { widths, samples };
  }

  end(): void {
    this.anchor = null;
  }
}

// ---- visual coverage bitmap (hex string of COVER_W * COVER_H bits) ----

export function decodeCoverage(hex: string): Uint8Array {
  const out = new Uint8Array(COVER_W * COVER_H);
  for (let i = 0; i < hex.length && i * 4 < out.length; i++) {
    const v = parseInt(hex[i]!, 16);
    if (Number.isNaN(v)) continue;
    for (let b = 0; b < 4; b++) if (v & (8 >> b)) out[i * 4 + b] = 1;
  }
  return out;
}

export function encodeCoverage(bits: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bits.length; i += 4) {
    const v = (bits[i]! << 3) | (bits[i + 1]! << 2) | (bits[i + 2]! << 1) | bits[i + 3]!;
    s += v.toString(16);
  }
  return s.replace(/0+$/, '');
}

export function stampCoverage(bits: Uint8Array, mask: Uint8Array, x: number, y: number, r: number): number {
  let added = 0;
  const r2 = r * r;
  for (let yy = Math.floor(y - r); yy <= Math.ceil(y + r); yy++)
    for (let xx = Math.floor(x - r); xx <= Math.ceil(x + r); xx++) {
      if (xx < 0 || yy < 0 || xx >= COVER_W || yy >= COVER_H) continue;
      if ((xx - x) ** 2 + (yy - y) ** 2 > r2) continue;
      const i = yy * COVER_W + xx;
      if (mask[i] && !bits[i]) {
        bits[i] = 1;
        added++;
      }
    }
  return added;
}
