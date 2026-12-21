import { describe, expect, it } from 'vitest';
import { MiningWindow } from '../src/core/mining';
import { ceilingFromTaps, gradeOf } from '../src/core/score';
import { newGame } from './helpers';

describe('sliding 10 s window', () => {
  it('a tap at 0 ms expires exactly at 10,000 ms', () => {
    const w = new MiningWindow();
    w.tap(0);
    expect(w.live(9_999)).toBe(1);
    expect(w.live(10_000)).toBe(0);
  });

  it('a tap at 1 ms still counts at 10,000 ms', () => {
    const w = new MiningWindow();
    w.tap(1);
    expect(w.live(10_000)).toBe(1);
    expect(w.live(10_001)).toBe(0);
  });

  it('waiting lowers the live count, even with no new taps', () => {
    const w = new MiningWindow();
    for (let t = 0; t < 5_000; t += 100) w.tap(t); // 50 taps
    expect(w.live(5_000)).toBe(50);
    expect(w.live(12_000)).toBe(29); // taps at 2100..4900 remain
    expect(w.live(15_000)).toBe(0);
  });

  it('an empty window cannot extract', () => {
    const w = new MiningWindow();
    expect(w.canExtract(0)).toEqual({ ok: false, reason: 'not-started' });
    w.tap(0);
    expect(w.canExtract(5_000)).toEqual({ ok: false, reason: 'too-early' });
    expect(w.canExtract(10_000)).toEqual({ ok: false, reason: 'empty' });
  });

  it('extract unlocks 10 s after the first press and keeps the live count', () => {
    const w = new MiningWindow();
    w.tap(100);
    w.tap(9_000);
    expect(w.canExtract(10_099).ok).toBe(false);
    expect(w.canExtract(10_100)).toEqual({ ok: true, live: 1 });
  });

  it('ceiling formula, meter and grade bands', () => {
    expect(ceilingFromTaps(63)).toBe(90);
    expect(gradeOf(90)).toBe('A');
    expect(ceilingFromTaps(70)).toBe(100);
    expect(ceilingFromTaps(95)).toBe(100);
    expect(ceilingFromTaps(1)).toBe(1);
    expect(ceilingFromTaps(0)).toBe(0);
    const bands: [number, string][] = [
      [100, 'S'], [95, 'S'], [94, 'A'], [85, 'A'], [84, 'B'], [70, 'B'], [69, 'C'], [55, 'C'], [54, 'D'], [40, 'D'], [39, 'F'], [0, 'F'],
    ];
    for (const [s, g] of bands) expect(gradeOf(s)).toBe(g);
  });
});

describe('extraction through the game', () => {
  it('awards one sealed stone from the live count at that instant and clears the window', () => {
    const { game, clock } = newGame();
    game.mineTap(clock.now()); // starts the attempt; expires exactly when Extract unlocks
    for (let i = 0; i < 63; i++) {
      clock.advance(150); // 63 more taps over 9.45 s
      game.mineTap(clock.now());
    }
    clock.t = game.mining.readyAt()!; // the 63 later taps are all still live
    const r = game.extract(clock.now());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.live).toBe(63);
    expect(r.stone.maxScore).toBe(90);
    expect(r.stone.stage).toBe('sealed');
    expect(Object.values(game.state.stones).filter((s) => s.owner === 'player')).toHaveLength(1);
    // Repeated extraction cannot reuse taps.
    const again = game.extract(clock.now());
    expect(again.ok).toBe(false);
    clock.advance(20_000);
    expect(game.extract(clock.now()).ok).toBe(false);
    expect(game.queue('smash')).toHaveLength(1);
  });

  it('only taps inside the window count at extraction', () => {
    const { game, clock } = newGame();
    for (let i = 0; i < 40; i++) {
      game.mineTap(clock.now());
      clock.advance(100);
    } // 40 taps over 4 s
    clock.advance(8_000); // now 13,000: taps at 1,000..3,000 have expired
    const r = game.extract(clock.now());
    expect(r.ok && r.live).toBe(19);
  });

  it('cancelling an attempt (leave Mine / hide page) discards unclaimed taps but never a stone', () => {
    const { game, clock } = newGame();
    for (let i = 0; i < 30; i++) {
      game.mineTap(clock.now());
      clock.advance(400);
    }
    const r = game.extract(clock.now());
    expect(r.ok).toBe(true);
    for (let i = 0; i < 30; i++) game.mineTap(clock.now());
    game.cancelMining();
    expect(game.mining.started).toBe(false);
    clock.advance(11_000);
    expect(game.extract(clock.now()).ok).toBe(false);
    expect(game.queue('smash')).toHaveLength(1);
  });

  it('species is picked once at extraction and survives reload', () => {
    const { game, clock, storage } = newGame(42);
    game.mineTap(clock.now());
    clock.advance(100);
    for (let i = 0; i < 10; i++) game.mineTap(clock.now());
    clock.advance(9_900);
    const r = game.extract(clock.now());
    if (!r.ok) throw new Error('extract');
    expect(r.live).toBe(10);
    const again = newGame(999, storage, clock).game;
    expect(again.stone(r.stone.id)).toEqual(r.stone);
  });
});
