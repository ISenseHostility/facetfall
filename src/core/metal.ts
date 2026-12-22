import { BALANCE } from './balance';
import type { Item, Metal, Method, OreGrade, OreLot, Piece } from './types';

export interface MetalInfo {
  name: string;
  /** The one method that catches it: heavy metals pan, magnetic ones lift, the rest float. */
  method: Method;
  /** Melting point, °C. */
  melts: number;
}

export const METAL_INFO: Record<Metal, MetalInfo> = {
  copper: { name: 'Copper', method: 'froth', melts: 1085 },
  iron: { name: 'Iron', method: 'magnet', melts: 1538 },
  cobalt: { name: 'Cobalt', method: 'magnet', melts: 1495 },
  silver: { name: 'Silver', method: 'froth', melts: 962 },
  platinum: { name: 'Platinum', method: 'pan', melts: 1768 },
  gold: { name: 'Gold', method: 'pan', melts: 1064 },
};

export interface ItemInfo {
  name: string;
  /** Metal it takes, mm³. */
  volume: number;
  /** Gem slots, all optional. */
  slots: number;
  /** Coins for the work, on top of the metal. */
  work: number;
}

export const ITEM_INFO: Record<Item, ItemInfo> = {
  charm: { name: 'Charm', volume: 400, slots: 0, work: 16 },
  band: { name: 'Band', volume: 500, slots: 0, work: 20 },
  ring: { name: 'Ring', volume: 600, slots: 1, work: 25 },
  earrings: { name: 'Earrings', volume: 800, slots: 2, work: 34 },
  pendant: { name: 'Pendant', volume: 900, slots: 1, work: 38 },
  trilogy: { name: 'Trilogy ring', volume: 1000, slots: 3, work: 42 },
  brooch: { name: 'Brooch', volume: 1200, slots: 1, work: 50 },
  chain: { name: 'Chain', volume: 1500, slots: 0, work: 65 },
  bracelet: { name: 'Bracelet', volume: 2200, slots: 3, work: 95 },
  necklace: { name: 'Necklace', volume: 3000, slots: 3, work: 135 },
  armband: { name: 'Armband', volume: 4500, slots: 3, work: 210 },
  crown: { name: 'Crown', volume: 8000, slots: 3, work: 400 },
};

/** Metal still in the lot: what the grade put there minus every loss, whole mm³. */
export function metalLeft(lot: OreLot): number {
  const l = lot.lost;
  return Math.max(0, Math.round(lot.metalIn - l.crush - l.sieve - l.separate - l.smelt));
}

export function metalContent(size: number, grade: OreGrade): number {
  return Math.round(size * BALANCE.ore.gradeShare[grade]);
}

/** What pure metal sells for, as an ingot. */
export function metalPrice(metal: Metal, volume: number): number {
  return Math.max(1, Math.round((BALANCE.market.metal[metal] * volume) / 1000));
}

export function orePrice(lot: Pick<OreLot, 'metal' | 'metalIn'>): number {
  const { priceShare, minPrice } = BALANCE.ore;
  return Math.max(minPrice, Math.ceil(((BALANCE.market.metal[lot.metal] * lot.metalIn) / 1000) * priceShare));
}

/**
 * What the merchant gives for ore, at any stage before it is metal. It goes by the metal
 * still in it, and is always less than the ore cost: the profit is in the smelting.
 */
export function oreSellPrice(lot: OreLot): number {
  const { priceShare, sellShare } = BALANCE.ore;
  return Math.max(1, Math.floor(((BALANCE.market.metal[lot.metal] * metalLeft(lot)) / 1000) * priceShare * sellShare));
}

/** A piece without its gems. */
export function castingPrice(piece: Pick<Piece, 'metal' | 'item' | 'volume'>): number {
  return Math.round(((BALANCE.market.metal[piece.metal] * piece.volume) / 1000) * BALANCE.cast.metalFactor) + ITEM_INFO[piece.item].work;
}

/** How long it takes to pour this much metal, ms. */
export function pourMs(volume: number): number {
  const { baseMs, msPerCm3, maxMs } = BALANCE.cast.pour;
  return Math.min(maxMs, Math.round(baseMs + (msPerCm3 * volume) / 1000));
}

/** "2.45 cm³" */
export function cm3(mm3: number): string {
  return `${(Math.round(mm3 / 10) / 100).toFixed(2)} cm³`;
}
