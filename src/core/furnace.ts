import { BALANCE } from './balance';
import { METAL_INFO } from './metal';
import type { Metal, SmeltState } from './types';

export function newSmelt(): SmeltState {
  return { temp: 0, air: 0, lit: false, ms: 0, outMs: 0 };
}

/**
 * First and last green step of the bar for this metal: from its melting point up. A better lining
 * adds steps at the top, and below the melting point once there is no more room above.
 */
export function heatZone(metal: Metal, extra = 0): { start: number; end: number } {
  const { steps, zoneSteps, maxCelsius } = BALANCE.smelt;
  const size = zoneSteps + extra;
  const melts = Math.ceil((METAL_INFO[metal].melts / maxCelsius) * steps);
  const start = Math.min(melts, steps - size);
  return { start, end: start + size - 1 };
}

/** Step on the bar. The same value is drawn and judged. */
export function heatStep(temp: number): number {
  const { steps } = BALANCE.smelt;
  return Math.max(0, Math.min(steps - 1, Math.floor(temp * steps)));
}

export type Heat = 'cold' | 'green' | 'hot';

export function heatOf(metal: Metal, temp: number, extra = 0): Heat {
  const s = heatStep(temp);
  const z = heatZone(metal, extra);
  return s < z.start ? 'cold' : s > z.end ? 'hot' : 'green';
}

export function smeltDone(s: SmeltState): boolean {
  return s.ms >= BALANCE.smelt.durationMs;
}

/** Share of the metal lost so far. */
export function smeltLoss(s: SmeltState): number {
  return Math.min(1, (s.outMs / 1000) * BALANCE.smelt.lossPerSecond);
}

const STEP_MS = 10;

/** Run the furnace for `dtMs` with the bellows held or not. Changes `s` in place. */
export function runFurnace(s: SmeltState, metal: Metal, blowing: boolean, dtMs: number, extra = 0): void {
  const { heat, cool, ambient, airMs, durationMs } = BALANCE.smelt;
  let left = dtMs;
  while (left > 0 && !smeltDone(s)) {
    const ms = Math.min(STEP_MS, left);
    left -= ms;
    s.air += ((blowing ? 1 : 0) - s.air) * (1 - Math.exp(-ms / airMs));
    s.temp += ((heat * s.air - cool * (s.temp + ambient)) * ms) / 1000;
    s.temp = Math.max(0, Math.min(1, s.temp));
    const green = heatOf(metal, s.temp, extra) === 'green';
    if (green) s.lit = true;
    if (s.lit) {
      const counted = Math.min(ms, durationMs - s.ms);
      s.ms += counted;
      if (!green) s.outMs += counted;
    }
  }
}
