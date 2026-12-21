import { BALANCE } from './balance';
import type { Species } from './types';

/** The one sale-price function: every view and every trade uses it. */
export function sellPrice(species: Species, score: number): number {
  const { base, sellFloor, sellCurve } = BALANCE.market;
  const s = Math.max(0, Math.min(100, score)) / 100;
  return Math.round(base[species] * (sellFloor + sellCurve * s * s));
}

/** Merchant asks 20% over what they would pay, rounded up: buybacks never profit. */
export function buyPrice(species: Species, score: number): number {
  return Math.ceil(sellPrice(species, score) * BALANCE.market.buyMarkup);
}
