import { BALANCE } from './balance';
import { COVER_H, COVER_W } from './polish';
import type { OreLot } from './types';

/** The round floor of the mortar inside the 32x32 grinding frame. */
export const BOWL_MASK: Uint8Array = (() => {
  const m = new Uint8Array(COVER_W * COVER_H);
  for (let y = 0; y < COVER_H; y++)
    for (let x = 0; x < COVER_W; x++) if (Math.hypot(x - 15.5, y - 15.5) <= 15.5) m[y * COVER_W + x] = 1;
  return m;
})();

/** The bowl's width is the unit that grinding is measured in. */
export const BOWL_W = COVER_W;

export function inBowl(x: number, y: number): boolean {
  return Math.hypot(x - 16, y - 16) <= 16;
}

/** How fine the ore is, 0 (gravel) to 1 (dust). */
export function fineness(g: OreLot['grind']): number {
  const { passes, passWidths } = BALANCE.grind;
  return Math.min(1, (g.passes + Math.min(1, g.progress / passWidths)) / passes);
}
