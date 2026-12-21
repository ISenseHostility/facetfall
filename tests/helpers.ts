import { Game, type Clock } from '../src/core/game';
import { MemoryStorage } from '../src/core/save';
import { buildShell, gemMask } from '../src/core/shell';
import type { Stone } from '../src/core/types';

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
