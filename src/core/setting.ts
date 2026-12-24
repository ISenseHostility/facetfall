import { BALANCE } from './balance';
import { sweepStep, widen, zoneIn, type FacetGrade, type Zone } from './cut';
import type { GemSlot, Piece, SettingStyle } from './types';

/** Bars a setting takes: one per prong, or a single one for flush. */
export function barsFor(style: SettingStyle): number {
  return BALANCE.set[style].bars;
}

export function settingStep(style: SettingStyle, elapsedMs: number): number {
  return sweepStep(elapsedMs, BALANCE.set[style]);
}

/** The zone of bar `bar` of slot `slot`. Fixed per piece, so leaving and coming back changes nothing. */
export function settingZone(piece: Pick<Piece, 'seed'>, slot: number, style: SettingStyle, bar: number, extra = 0): Zone {
  return zoneIn(widen(BALANCE.set[style], extra), piece.seed, slot * 8 + bar, style === 'prong' ? 0x9a1 : 0xf15);
}

export function newSlot(): GemSlot {
  return { stoneId: null, style: null, bars: [] };
}

export function slotEmpty(s: GemSlot): boolean {
  return s.stoneId === null;
}

export function slotDone(s: GemSlot): boolean {
  return s.style !== null && s.bars.length >= barsFor(s.style);
}

/** Gem locked in, bars still to go. */
export function slotOpen(s: GemSlot): boolean {
  return !slotEmpty(s) && !slotDone(s);
}

export function barEffect(style: SettingStyle, grade: FacetGrade): number {
  return BALANCE.set.effect[style][grade];
}

/** What the setting does to the gem's price: 1 is unchanged. */
export function settingFactor(s: GemSlot): number {
  if (!s.style) return 1;
  let f = 1;
  for (const b of s.bars) f += barEffect(s.style, b);
  return f;
}
