import { BALANCE } from './balance';
import { stepGrade, type FacetGrade } from './cut';
import { heatOf, heatZone, newSmelt, runFurnace, smeltDone, smeltLoss } from './furnace';
import { BOWL_MASK } from './grind';
import { sellPrice } from './market';
import { castingPrice, cm3, ITEM_INFO, METAL_INFO, metalContent, metalLeft, metalPrice, orePrice, oreSellPrice } from './metal';
import { decodeCoverage, encodeCoverage, stampCoverage, type Pt } from './polish';
import { pickWeighted } from './rng';
import { scoreOf } from './score';
import { newSlot, settingFactor, settingZone, slotDone, slotEmpty, slotOpen } from './setting';
import { buildOre, classify, ORE_VARIANTS } from './shell';
import { sieveDone, sieveLoss, type Shaken } from './sieve';
import { toolOf } from './tools';
import {
  ITEMS, METALS, METHODS, ORE_GRADES,
  type GemSlot, type Ingot, type Item, type Metal, type Method, type OreLot, type OreStage, type Piece, type SaveData, type SettingStyle, type Stone,
} from './types';
import type { Fail } from './game';

/** The benches that work on a lot of ore, in order. */
export const ORE_STEPS = ['crush', 'grind', 'sieve', 'separate', 'smelt'] as const;
export type OreStep = (typeof ORE_STEPS)[number];

/** Which lots each bench takes. */
export const STAGE_FOR: Record<OreStep, OreStage> = {
  crush: 'raw',
  grind: 'gravel',
  sieve: 'dust',
  separate: 'sifted',
  smelt: 'concentrate',
};

/** The bench a lot is waiting at. */
export const stepOf = (lot: OreLot): OreStep => ORE_STEPS.find((s) => STAGE_FOR[s] === lot.stage)!;

/** What the forge needs from the game: the save, its random numbers and its bookkeeping. */
export interface ForgeHost {
  state(): SaveData;
  wall(): number;
  random(): number;
  newId(prefix: string): { id: string; serial: number };
  commit(): void;
  markDirty(): void;
  emit(): void;
  log(kind: 'sell' | 'buy', id: string, coins: number): void;
  /** A lot has become metal. */
  smelted(): void;
}

export type CrushResult = { ok: true; target: 'rock' | 'gravel' | 'empty'; patch: number; lost: number; finished: boolean; lot: OreLot } | Fail;
export type SeparateResult = { ok: true; right: boolean; lost: number; lot: OreLot } | Fail;
export type CastResult = { ok: true; piece: Piece | null; ingot: Ingot | null } | Fail;
export type MetalSale = { ok: true; coins: number } | Fail;
export type BarResult = { ok: true; grade: FacetGrade; slotDone: boolean; piece: Piece } | Fail;

const fail = (reason: string, message: string): Fail => ({ ok: false, reason, message });

const oldestFirst = <T extends { serial: number }>(list: T[]): T[] => list.sort((a, b) => a.serial - b.serial);

/** Everything between a lump of ore and a finished piece of jewellery. */
export class Forge {
  constructor(private readonly host: ForgeHost) {}

  private get state(): SaveData {
    return this.host.state();
  }

  // ---------------------------------------------------------------- queries

  lot(id: string | null | undefined): OreLot | null {
    return (id && this.state.ores[id]) || null;
  }

  ingot(id: string | null | undefined): Ingot | null {
    return (id && this.state.ingots[id]) || null;
  }

  piece(id: string | null | undefined): Piece | null {
    return (id && this.state.pieces[id]) || null;
  }

  offers(): OreLot[] {
    return oldestFirst(Object.values(this.state.ores).filter((l) => l.owner === 'merchant'));
  }

  /** Every lot in the workshop, whatever its stage. */
  lots(): OreLot[] {
    return oldestFirst(Object.values(this.state.ores).filter((l) => l.owner === 'player'));
  }

  queue(step: OreStep): OreLot[] {
    return this.lots().filter((l) => l.stage === STAGE_FOR[step]);
  }

  /** The lot on a bench. */
  current(step: OreStep): OreLot | null {
    const q = this.queue(step);
    return q.find((l) => l.id === this.state.active[step]) ?? q[0] ?? null;
  }

  ingots(): Ingot[] {
    return oldestFirst(Object.values(this.state.ingots));
  }

  pieces(): Piece[] {
    return oldestFirst(Object.values(this.state.pieces));
  }

  /** Pieces that still take a gem, half-set ones first. */
  settable(): Piece[] {
    const open = (p: Piece) => (p.slots.some(slotOpen) ? 0 : 1);
    return this.pieces()
      .filter((p) => p.slots.some((s) => !slotDone(s)))
      .sort((a, b) => open(a) - open(b) || a.serial - b.serial);
  }

  /** Finished gems of the player that are free to set, best first. */
  looseGems(): Stone[] {
    return Object.values(this.state.stones)
      .filter((s) => s.owner === 'player' && s.stage === 'finished' && (s.disposition === 'kept' || s.disposition === 'pending'))
      .sort((a, b) => this.gemPrice(b) - this.gemPrice(a) || a.serial - b.serial);
  }

  molten(metal: Metal): number {
    return this.state.crucible[metal];
  }

  private gemPrice(s: Stone): number {
    return sellPrice(s.species, scoreOf(s));
  }

  /** What the gem in a slot adds to the piece, setting included. */
  slotPrice(slot: GemSlot): number {
    const stone = slot.stoneId ? this.state.stones[slot.stoneId] : undefined;
    return stone ? Math.round(this.gemPrice(stone) * settingFactor(slot)) : 0;
  }

  piecePrice(p: Piece): number {
    return castingPrice(p) + p.slots.reduce((sum, s) => sum + this.slotPrice(s), 0);
  }

  ingotPrice(i: Ingot): number {
    return metalPrice(i.metal, i.volume);
  }

  // ---------------------------------------------------------------- ore market

  /** Fill the merchant's ore shelf. There is always something cheap on it. */
  restockOre(): void {
    const { stock, gradeWeight, metalWeight, sizeMin, sizeMax, sizeStep } = BALANCE.ore;
    const rnd = () => this.host.random();
    for (let have = this.offers().length; have < stock; have++) {
      const cheap = this.offers().filter((l) => l.metal === 'iron' || l.metal === 'copper').length;
      const { id, serial } = this.host.newId('OR');
      const metal = pickWeighted(rnd, cheap < 2 ? (['iron', 'copper'] as const) : METALS, metalWeight);
      const grade = pickWeighted(rnd, ORE_GRADES, gradeWeight);
      const size = sizeMin + sizeStep * Math.floor(rnd() * ((sizeMax - sizeMin) / sizeStep + 1));
      this.state.ores[id] = {
        id,
        serial,
        seed: Math.floor(rnd() * 2 ** 31),
        metal,
        grade,
        owner: 'merchant',
        stage: 'raw',
        createdAt: this.host.wall(),
        boughtFor: null,
        size,
        metalIn: metalContent(size, grade),
        lost: { crush: 0, sieve: 0, separate: 0, smelt: 0 },
        crush: { variant: Math.floor(rnd() * ORE_VARIANTS), removed: [] },
        grind: { passes: 0, progress: 0, coverage: '' },
        sieve: { progress: 0, spill: 0 },
        method: null,
        smelt: newSmelt(),
      };
    }
  }

  buyOre(id: string): { ok: true; coins: number; lot: OreLot } | Fail {
    const lot = this.lot(id);
    if (!lot || lot.owner !== 'merchant') return fail('not-listed', 'The merchant no longer has that ore.');
    const price = orePrice(lot);
    if (this.state.coins < price) return fail('funds', `Not enough coins: need ${price}, have ${this.state.coins}.`);
    this.state.coins -= price;
    lot.owner = 'player';
    lot.boughtFor = price;
    this.state.stats.bought += 1;
    this.state.active.crush ??= lot.id;
    this.host.log('buy', lot.id, -price);
    this.restockOre();
    this.host.commit();
    return { ok: true, coins: -price, lot };
  }

  // ---------------------------------------------------------------- the ore benches

  private onBench(id: string, step: OreStep): OreLot | null {
    const lot = this.lot(id);
    return lot && lot.owner === 'player' && lot.stage === STAGE_FOR[step] ? lot : null;
  }

  /** One hammer blow at a native pixel. Rock breaks into gravel; gravel scatters. */
  crush(id: string, x: number, y: number): CrushResult {
    const lot = this.onBench(id, 'crush');
    if (!lot) return fail('stage', 'That ore is already crushed.');
    const layout = buildOre(lot.seed, lot.crush.variant);
    const done = new Set(lot.crush.removed);
    const hit = classify(layout, null, done, x, y);
    if (hit.kind === 'empty') {
      const patch = layout.patch[y * layout.w + x] ?? -1;
      const inside = x >= 0 && y >= 0 && x < layout.w && y < layout.h && patch >= 0;
      if (!inside) return { ok: true, target: 'empty', patch: -1, lost: 0, finished: false, lot };
      const before = lot.lost.crush;
      lot.lost.crush = Math.min(lot.metalIn * BALANCE.crush.maxLoss, before + lot.metalIn * BALANCE.crush.scatter);
      this.host.commit();
      return { ok: true, target: 'gravel', patch, lost: lot.lost.crush - before, finished: false, lot };
    }
    if (hit.kind !== 'rock') return { ok: true, target: 'empty', patch: -1, lost: 0, finished: false, lot };
    lot.crush.removed.push(hit.patch);
    const finished = lot.crush.removed.length >= layout.count;
    if (finished) lot.stage = 'gravel';
    this.host.commit();
    return { ok: true, target: 'rock', patch: hit.patch, lost: 0, finished, lot };
  }

  /** Pestle travel in bowl widths, already filtered by RubTracker. */
  grind(id: string, widths: number, samples: readonly Pt[] = []): { passDone: boolean; finished: boolean } {
    const none = { passDone: false, finished: false };
    const lot = this.onBench(id, 'grind');
    if (!lot || !(widths > 0)) return none;
    const g = lot.grind;
    const { passes, passWidths, brushRadius } = BALANCE.grind;
    if (samples.length) {
      const bits = decodeCoverage(g.coverage);
      for (const s of samples) stampCoverage(bits, BOWL_MASK, s.x, s.y, brushRadius);
      g.coverage = encodeCoverage(bits);
    }
    g.progress += widths * toolOf(this.state, 'mill');
    if (g.progress + 1e-9 < passWidths) {
      this.host.markDirty();
      this.host.emit();
      return none;
    }
    g.passes += 1;
    g.progress = 0;
    g.coverage = '';
    if (g.passes >= passes) lot.stage = 'dust';
    this.host.commit();
    return { passDone: true, finished: lot.stage === 'dust' };
  }

  /** Sieve travel from SieveTracker. */
  sift(id: string, shaken: Shaken): { finished: boolean } {
    const lot = this.onBench(id, 'sieve');
    if (!lot || (shaken.travel <= 0 && shaken.spill <= 0)) return { finished: false };
    lot.sieve.progress += shaken.travel * toolOf(this.state, 'mill');
    lot.sieve.spill += shaken.spill;
    lot.lost.sieve = (lot.metalIn - lot.lost.crush) * sieveLoss(lot.sieve.spill);
    if (sieveDone(lot.sieve.progress)) {
      lot.stage = 'sifted';
      this.host.commit();
      return { finished: true };
    }
    this.host.markDirty();
    this.host.emit();
    return { finished: false };
  }

  /** The player's pick. There is no second try: the waste is gone. */
  separate(id: string, method: Method): SeparateResult {
    const lot = this.onBench(id, 'separate');
    if (!lot) return fail('stage', 'Nothing here to separate.');
    if (!METHODS.includes(method)) return fail('method', 'Unknown method.');
    const right = METAL_INFO[lot.metal].method === method;
    lot.method = method;
    lot.lost.separate = right ? 0 : (lot.metalIn - lot.lost.crush - lot.lost.sieve) * BALANCE.separate.wrongLoss;
    lot.stage = 'concentrate';
    this.host.commit();
    return { ok: true, right, lost: lot.lost.separate, lot };
  }

  /**
   * Run the furnace for a moment. When the clock is up the metal goes into the
   * crucible and the lot is gone; the caller gets it back once, to show the result.
   */
  blow(id: string, blowing: boolean, dtMs: number): { finished: boolean; got: number; lot: OreLot | null } {
    const lot = this.onBench(id, 'smelt');
    if (!lot || !(dtMs > 0)) return { finished: false, got: 0, lot };
    runFurnace(lot.smelt, lot.metal, blowing, dtMs, toolOf(this.state, 'lining'));
    const l = lot.lost;
    l.smelt = (lot.metalIn - l.crush - l.sieve - l.separate) * smeltLoss(lot.smelt);
    if (!smeltDone(lot.smelt)) {
      this.host.markDirty();
      return { finished: false, got: 0, lot };
    }
    const got = metalLeft(lot);
    this.state.crucible[lot.metal] += got;
    this.state.active.cast = lot.metal;
    this.state.stats.smelted += 1;
    delete this.state.ores[lot.id];
    // fresh ore reaches the market while the player is busy here
    for (const o of this.offers().slice(0, BALANCE.ore.turnover)) delete this.state.ores[o.id];
    this.restockOre();
    this.host.smelted();
    this.host.commit();
    return { finished: true, got, lot };
  }

  heat(lot: OreLot) {
    return heatOf(lot.metal, lot.smelt.temp, toolOf(this.state, 'lining'));
  }

  /** The green of the furnace for this lot. */
  heatZone(lot: OreLot) {
    return heatZone(lot.metal, toolOf(this.state, 'lining'));
  }

  // ---------------------------------------------------------------- casting

  /** Pour a jewellery item, or an ingot of any volume (all of the metal when none is given). */
  cast(metal: Metal, what: Item | 'ingot', volume?: number): CastResult {
    if (!METALS.includes(metal)) return fail('metal', 'Unknown metal.');
    const have = this.molten(metal);
    if (what === 'ingot') {
      const v = Math.round(volume ?? have);
      if (!(v > 0) || v > have) return fail('metal', `There is only ${cm3(have)} of ${METAL_INFO[metal].name.toLowerCase()} in the crucible.`);
      const { id, serial } = this.host.newId('IN');
      const ingot: Ingot = { id, serial, metal, volume: v, createdAt: this.host.wall() };
      this.state.ingots[id] = ingot;
      this.pour(metal, v);
      return { ok: true, piece: null, ingot };
    }
    if (!ITEMS.includes(what)) return fail('item', 'Unknown item.');
    const info = ITEM_INFO[what];
    if (have < info.volume)
      return fail('metal', `${info.name} needs ${cm3(info.volume)}. There is ${cm3(have)} in the crucible.`);
    const { id, serial } = this.host.newId('JW');
    const piece: Piece = {
      id,
      serial,
      seed: Math.floor(this.host.random() * 2 ** 31),
      metal,
      item: what,
      volume: info.volume,
      createdAt: this.host.wall(),
      slots: Array.from({ length: info.slots }, newSlot),
    };
    this.state.pieces[id] = piece;
    this.pour(metal, info.volume);
    return { ok: true, piece, ingot: null };
  }

  private pour(metal: Metal, volume: number): void {
    this.state.crucible[metal] -= volume;
    this.state.active.cast = metal;
    this.state.stats.cast += 1;
    this.host.commit();
  }

  /** Back into the crucible, without loss. */
  meltIngot(id: string): { ok: true; metal: Metal; volume: number } | Fail {
    const ingot = this.ingot(id);
    if (!ingot) return fail('missing', 'That ingot is gone.');
    delete this.state.ingots[id];
    this.state.crucible[ingot.metal] += ingot.volume;
    this.state.active.cast = ingot.metal;
    this.host.commit();
    return { ok: true, metal: ingot.metal, volume: ingot.volume };
  }

  // ---------------------------------------------------------------- setting

  /** The zone of the next bar of a slot. */
  zoneFor(piece: Piece, slotNo: number, style: SettingStyle) {
    return settingZone(piece, slotNo, style, piece.slots[slotNo]!.bars.length, toolOf(this.state, 'loupe'));
  }

  /**
   * One bar of a setting. The first bar locks the gem and the style into the slot;
   * after that `stoneId` and `style` are whatever was locked.
   */
  setBar(pieceId: string, slotNo: number, stoneId: string, style: SettingStyle, step: number): BarResult {
    const piece = this.piece(pieceId);
    const slot = piece?.slots[slotNo];
    if (!piece || !slot) return fail('missing', 'No such gem slot.');
    if (slotDone(slot)) return fail('done', 'This slot is already set.');
    if (piece.slots.some((s, i) => i !== slotNo && slotOpen(s))) return fail('busy', 'Finish the gem you started first.');
    if (slotEmpty(slot)) {
      const stone = this.looseGems().find((s) => s.id === stoneId);
      if (!stone) return fail('gem', 'Choose a finished gem first.');
      if (style !== 'prong' && style !== 'flush') return fail('style', 'Choose a setting first.');
      slot.stoneId = stone.id;
      slot.style = style;
      stone.disposition = 'set';
      if (this.state.active.collection === stone.id) this.state.active.collection = null;
    }
    const st = slot.style!;
    const s = Math.max(0, Math.min(BALANCE.set[st].steps - 1, Math.floor(step)));
    const grade = stepGrade(s, this.zoneFor(piece, slotNo, st));
    slot.bars.push(grade);
    this.host.commit();
    return { ok: true, grade, slotDone: slotDone(slot), piece };
  }

  // ---------------------------------------------------------------- selling

  /** Ore can go at any stage, for less than it cost. */
  sellOre(id: string): MetalSale {
    const lot = this.lot(id);
    if (!lot || lot.owner !== 'player') return fail('missing', 'You do not have that ore.');
    delete this.state.ores[id];
    return this.earn(id, oreSellPrice(lot));
  }

  sellIngot(id: string): MetalSale {
    const ingot = this.ingot(id);
    if (!ingot) return fail('missing', 'You do not have that ingot.');
    delete this.state.ingots[id];
    return this.earn(id, this.ingotPrice(ingot));
  }

  /** Sells the piece with every gem in it. */
  sellPiece(id: string): MetalSale {
    const piece = this.piece(id);
    if (!piece) return fail('missing', 'You do not have that piece.');
    if (piece.slots.some(slotOpen)) return fail('busy', 'Finish setting its gem first.');
    const coins = this.piecePrice(piece);
    for (const s of piece.slots) if (s.stoneId) delete this.state.stones[s.stoneId];
    delete this.state.pieces[id];
    return this.earn(id, coins);
  }

  private earn(id: string, coins: number): MetalSale {
    if (this.state.active.collection === id) this.state.active.collection = null;
    this.state.coins += coins;
    this.state.stats.sold += 1;
    this.host.log('sell', id, coins);
    this.host.commit();
    return { ok: true, coins };
  }

  /** The gem in a slot. */
  gemIn(slot: GemSlot): Stone | null {
    return slot.stoneId ? this.state.stones[slot.stoneId] ?? null : null;
  }
}
