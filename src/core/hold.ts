import { markerStep } from './cut';

export type HoldPhase = 'idle' | 'holding' | 'busy';

/**
 * Press-and-hold gate for the cutting bar. One pointer at a time; the release
 * of that pointer (wherever it happens: the view captures it) commits exactly
 * once. Extra pointers, repeated releases and input while busy are ignored. It
 * knows nothing about stones: whether there is anything left to cut is up to the
 * caller, so the gate always opens again after a facet. A
 * cancel (pointercancel, blur, hidden page, leaving the view) clears an
 * uncommitted hold without committing.
 */
export class HoldController {
  phase: HoldPhase = 'idle';
  private pointerId: number | null = null;
  private startT = 0;

  constructor(private readonly stepAt: (elapsedMs: number) => number = markerStep) {}

  get activePointer(): number | null {
    return this.pointerId;
  }

  down(pointerId: number, t: number): boolean {
    if (this.phase !== 'idle') return false;
    this.phase = 'holding';
    this.pointerId = pointerId;
    this.startT = t;
    return true;
  }

  /** Marker step to draw while holding (same function as scoring). */
  stepNow(t: number): number | null {
    return this.phase === 'holding' ? this.stepAt(t - this.startT) : null;
  }

  /** Returns the committed step, or null when this release must be ignored. */
  up(pointerId: number, t: number): number | null {
    if (this.phase !== 'holding' || pointerId !== this.pointerId) return null;
    const step = this.stepAt(t - this.startT);
    this.phase = 'busy';
    this.pointerId = null;
    return step;
  }

  cancel(): boolean {
    if (this.phase !== 'holding') return false;
    this.phase = 'idle';
    this.pointerId = null;
    return true;
  }

  /** Result shown and rotation finished: accept the next press. */
  ready(): void {
    if (this.phase === 'busy') this.phase = 'idle';
  }

  reset(): void {
    this.phase = 'idle';
    this.pointerId = null;
  }
}
