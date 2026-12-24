import { BALANCE } from './balance';
import type { Species } from './types';

/** What a score does to the base price. */
export function scoreFactor(score: number): number {
  const { sellFloor, sellCurve } = BALANCE.market;
  const s = Math.max(0, Math.min(100, score)) / 100;
  return sellFloor + sellCurve * s * s;
}

/** The one sale-price function: every view and every trade uses it. */
export function sellPrice(species: Species, score: number): number {
  return Math.round(BALANCE.market.base[species] * scoreFactor(score));
}

/** Merchant asks 20% over what they would pay, rounded up: buybacks never profit. */
export function buyPrice(species: Species, score: number): number {
  return Math.ceil(sellPrice(species, score) * BALANCE.market.buyMarkup);
}
