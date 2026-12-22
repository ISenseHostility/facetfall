import { Game, type Clock } from '../src/core/game';
import { MemoryStorage } from '../src/core/save';
import { heatStep, heatZone } from '../src/core/furnace';
import { METAL_INFO, metalContent } from '../src/core/metal';
import { buildOre, buildShell, gemMask } from '../src/core/shell';
import type { Metal, OreGrade, OreLot, OreStage, Stone } from '../src/core/types';

export class FakeClock implements Clock {
  t = 1_000;
  w = 1_700_000_000_000;
  now(): number {
    return this.t;
  }
  wall(): number {
    return this.w + this.t;
  }
  advance(ms: number): void {
    this.t += ms;
  }
}

export function newGame(seed = 7, storage = new MemoryStorage(), clock = new FakeClock()) {
  const game = new Game({ storage, clock, seed });
  return { game, storage, clock };
}

/** Tap n times spread over the last `spanMs`, then wait for Extract and extract. */
export function mineStone(game: Game, clock: FakeClock, taps: number): Stone {
  // The press that starts an attempt expires exactly when Extract unlocks, so
  // tap once to start, then `taps` more that are all live at that instant.
  game.mineTap(clock.now());
  const step = Math.floor(9_000 / Math.max(1, taps));
  for (let i = 0; i < taps; i++) {
    clock.advance(step);
    game.mineTap(clock.now());
  }
  const ready = game.mining.readyAt()!;
  if (clock.now() < ready) clock.t = ready;
  const r = game.extract(clock.now());
  if (!r.ok) throw new Error(`extract failed: ${r.reason}`);
  return r.stone;
}

/** A native pixel of patch p (first in reading order). */
export function pixelOfPatch(stone: Stone, p: number): { x: number; y: number } {
  const layout = buildShell(stone.seed, stone.shell.variant);
  for (let i = 0; i < layout.patch.length; i++) if (layout.patch[i] === p) return { x: i % layout.w, y: Math.floor(i / layout.w) };
  throw new Error('no pixel');
}

/** A gem pixel under patch p, if any. */
export function gemPixelUnder(stone: Stone, p: number): { x: number; y: number } | null {
  const layout = buildShell(stone.seed, stone.shell.variant);
  const gem = gemMask(stone.species);
  for (let i = 0; i < layout.patch.length; i++)
    if (layout.patch[i] === p && gem.data[i]) return { x: i % layout.w, y: Math.floor(i / layout.w) };
  return null;
}

/** Open every remaining patch by striking rock only. */
export function openShell(game: Game, stone: Stone): void {
  const layout = buildShell(stone.seed, stone.shell.variant);
  for (let p = 0; p < layout.count; p++) {
    if (game.stone(stone.id)!.shell.removed.includes(p)) continue;
    const px = pixelOfPatch(stone, p);
    const r = game.strike(stone.id, px.x, px.y);
    if (!r.ok || r.target.kind !== 'rock') throw new Error('expected rock');
  }
}

/** Find a seed whose first extracted stone is the given species. */
export function seedFor(species: string): number {
  for (let seed = 1; seed < 5000; seed++) {
    const { game, clock } = newGame(seed);
    const s = mineStone(game, clock, 10);
    if (s.species === species) return seed;
  }
  throw new Error('no seed');
}

/** Buy a lump with a known metal, grade and size. */
export function buyLump(game: Game, metal: Metal, grade: OreGrade = 'B', size = 10_000): OreLot {
  const offer = game.forge.offers()[0]!;
  Object.assign(offer, { metal, grade, size, metalIn: metalContent(size, grade) });
  game.state.coins = Math.max(game.state.coins, 100_000);
  const r = game.forge.buyOre(offer.id);
  if (!r.ok) throw new Error(r.message);
  return r.lot;
}

/** A pixel in the middle of each area of a lump, in area order. */
export function lumpPixels(lot: OreLot): { x: number; y: number }[] {
  const l = buildOre(lot.seed, lot.crush.variant);
  return Array.from({ length: l.count }, (_, p) => {
    const i = l.patch.indexOf(p);
    return { x: i % l.w, y: Math.floor(i / l.w) };
  });
}

/** Take a lot to the wanted stage without losing any metal. */
export function workLot(game: Game, lot: OreLot, until: OreStage): void {
  const f = game.forge;
  const at = () => f.lot(lot.id)!.stage;
  if (at() === 'raw' && until !== 'raw') lumpPixels(lot).forEach((p, i) => lot.crush.removed.includes(i) || f.crush(lot.id, p.x, p.y));
  while (at() === 'gravel' && until !== 'gravel') f.grind(lot.id, 0.5);
  while (at() === 'dust' && until !== 'dust') f.sift(lot.id, { travel: 0.5, spill: 0 });
  if (at() === 'sifted' && until === 'concentrate') f.separate(lot.id, METAL_INFO[lot.metal].method);
  if (at() !== until) throw new Error(`stuck at ${at()}`);
}

/** Smelt with a steady hand: blow whenever the marker is in the lower half of the green. */
export function smeltLot(game: Game, lot: OreLot): number {
  const z = heatZone(lot.metal);
  for (let i = 0; i < 100_000; i++) {
    const r = game.forge.blow(lot.id, heatStep(lot.smelt.temp) < z.start + 2, 16);
    if (r.finished) return r.got;
  }
  throw new Error('the furnace never finished');
}

/** Finish a gem through the rules, ready to be set. */
export function finishedGem(game: Game, clock: FakeClock): Stone {
  const s = mineStone(game, clock, 70);
  openShell(game, s);
  game.chooseShape(s.id, 'square');
  while (game.stone(s.id)!.stage !== 'cut') game.commitFacet(s.id, game.zoneFor(game.stone(s.id)!).perfectStart);
  for (let pad = 0; pad < 3; pad++) {
    if (pad > 0) game.selectPad(s.id, pad);
    while (game.stone(s.id)!.polish.passes === pad) game.rub(s.id, 0.5);
  }
  return game.stone(s.id)!;
}
