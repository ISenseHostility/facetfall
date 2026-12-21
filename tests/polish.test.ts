import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { CENTER, finishedMask, gemWidthPx } from '../src/core/cut';
import { padOutcome, RubTracker, shineOf } from '../src/core/polish';
import type { Game } from '../src/core/game';
import { mineStone, newGame, openShell, type FakeClock } from './helpers';

function insideFor(shape: 'octagon' | 'square' | 'hexagon' = 'octagon') {
  const m = finishedMask(shape, []);
  return (x: number, y: number) => {
    const xi = Math.floor(x + 0.5);
    const yi = Math.floor(y + 0.5);
    return xi >= 0 && yi >= 0 && xi < 32 && yi < 32 && m[yi * 32 + xi]! > 0;
  };
}

function cutStone(seed = 13, taps = 70) {
  const env = newGame(seed);
  const stone = mineStone(env.game, env.clock, taps);
  openShell(env.game, stone);
  env.game.chooseShape(stone.id, 'octagon');
  for (let i = 0; i < 8; i++) env.game.commitFacet(stone.id, env.game.zoneFor(env.game.stone(stone.id)!).perfectStart);
  return { ...env, id: stone.id };
}

/** Rub in circles around the centre for `laps` laps; returns widths reported. */
function rubCircles(game: Game, clock: FakeClock, id: string, laps: number): number {
  const w = gemWidthPx('octagon');
  const tracker = new RubTracker(w, insideFor());
  const r = 4.5;
  let total = 0;
  tracker.start({ x: CENTER.x + r, y: CENTER.y }, clock.now());
  for (let i = 1; i <= laps * 48; i++) {
    clock.advance(16);
    const a = (i / 48) * Math.PI * 2;
    const p = { x: CENTER.x + Math.cos(a) * r, y: CENTER.y + Math.sin(a) * r };
    const m = tracker.move(p, clock.now());
    total += m.widths;
    if (m.widths > 0) game.rub(id, m.widths, m.samples);
  }
  tracker.end();
  return total;
}

function completePass(game: Game, clock: FakeClock, id: string): void {
  const s = game.stone(id)!;
  const startPasses = s.polish.passes;
  for (let guard = 0; guard < 50 && game.stone(id)!.polish.passes === startPasses; guard++) rubCircles(game, clock, id, 1);
  expect(game.stone(id)!.polish.passes).toBe(startPasses + 1);
}

describe('rub tracking', () => {
  const w = gemWidthPx('octagon');

  it('a tap, a stationary hold with jitter and plain waiting give nothing', () => {
    const t = new RubTracker(w, insideFor());
    t.start({ x: 15.5, y: 16.5 }, 0);
    let sum = 0;
    for (let i = 0; i < 600; i++) {
      const jitter = { x: 15.5 + (i % 2 ? 0.25 : -0.25), y: 16.5 + (i % 3 ? 0.2 : -0.2) };
      sum += t.move(jitter, i * 16).widths;
    }
    t.end();
    expect(sum).toBe(0);
  });

  it('movement outside the gem gives nothing', () => {
    const t = new RubTracker(w, insideFor());
    t.start({ x: 1, y: 1 }, 0);
    let sum = 0;
    for (let i = 0; i < 200; i++) sum += t.move({ x: 1 + (i % 2) * 2, y: 1 + ((i >> 1) % 2) * 2 }, i * 16).widths;
    expect(sum).toBe(0);
  });

  it('re-entering elsewhere never bridges the gap, and jumps are capped', () => {
    const t = new RubTracker(w, insideFor());
    t.start({ x: 15.5, y: 16.5 }, 0);
    // rub out past the left edge: only the inside part counts
    const inner = t.move({ x: 9.5, y: 16.5 }, 50).widths;
    expect(inner).toBeCloseTo(6 / w, 5);
    const crossing = t.move({ x: 2.5, y: 16.5 }, 100).widths; // 7 px move, ~3.5 px of it inside
    expect(crossing).toBeGreaterThan(0);
    expect(crossing).toBeLessThan(5 / w);
    const leftPart = inner + crossing;
    let sum = leftPart;
    // travel around outside the gem, then come back in on the far side
    for (const [i, p] of [
      [5.5, 3.5],
      [26.5, 3.5],
      [28.5, 16.5],
      [24.5, 16.5],
    ].entries())
      sum += t.move({ x: p[0]!, y: p[1]! }, 200 + i * 50).widths;
    expect(sum).toBe(leftPart);
    // a single huge in-gem jump is implausible
    const t2 = new RubTracker(w, insideFor());
    t2.start({ x: 9, y: 16.5 }, 0);
    expect(t2.move({ x: 22, y: 16.5 }, 16).widths).toBe(0);
  });

  it('back-and-forth or circular rubbing counts path length in gem widths', () => {
    const t = new RubTracker(w, insideFor());
    t.start({ x: 12, y: 16.5 }, 0);
    let sum = 0;
    let x = 12;
    for (let i = 1; i <= 100; i++) {
      x = i % 20 < 10 ? x + 0.6 : x - 0.6;
      sum += t.move({ x, y: 16.5 }, i * 16).widths;
    }
    expect(sum).toBeCloseTo((100 * 0.6) / w, 1);
  });
});

describe('polishing rules', () => {
  it('starts at 400; skipping ahead is blocked; the same pad changes nothing', () => {
    const { game, id } = cutStone();
    const p = game.stone(id)!.polish;
    expect(p.pad).toBe(0);
    expect(game.selectPad(id, 2).kind).toBe('blocked');
    expect(game.selectPad(id, 1).kind).toBe('blocked'); // 400 pass not done yet
    expect(game.selectPad(id, 0).kind).toBe('same');
    expect(game.stone(id)!.polish).toEqual(p);
  });

  it('a finished pass needs a manual switch to the next finer pad', () => {
    const { game, clock, id } = cutStone();
    completePass(game, clock, id);
    expect(shineOf(game.stone(id)!.polish)).toBeCloseTo(1 / 3);
    // more rubbing with 400 adds nothing
    const before = JSON.stringify(game.stone(id)!.polish);
    rubCircles(game, clock, id, 2);
    expect(JSON.stringify(game.stone(id)!.polish)).toBe(before);
    expect(game.selectPad(id, 2).kind).toBe('blocked');
    expect(game.selectPad(id, 1).kind).toBe('advance');
    expect(game.stone(id)!.polish.pad).toBe(1);
  });

  it('a pass takes about six gem widths of rubbing', () => {
    const { game, clock, id } = cutStone();
    let total = 0;
    while (game.stone(id)!.polish.passes === 0) total += rubCircles(game, clock, id, 1);
    expect(total).toBeGreaterThanOrEqual(BALANCE.polish.passWidths);
    expect(total).toBeLessThan(BALANCE.polish.passWidths + 2.5);
  });

  it('any backward switch resets to dull 400 and costs 2, 4, 6...; the count survives reload', () => {
    const { game, clock, id, storage } = cutStone();
    completePass(game, clock, id);
    game.selectPad(id, 1);
    completePass(game, clock, id);
    game.selectPad(id, 2);
    expect(game.stone(id)!.polish.pad).toBe(2);
    const r1 = game.selectPad(id, 1); // 3000 -> 1000
    expect(r1).toEqual({ kind: 'regress', penalty: 2 });
    let p = game.stone(id)!.polish;
    expect(p).toMatchObject({ pad: 0, passes: 0, progress: 0, regressions: 1 });
    expect(shineOf(p)).toBe(0);
    expect(game.score(game.stone(id)!)).toBe(98);
    completePass(game, clock, id);
    game.selectPad(id, 1);
    expect(game.selectPad(id, 0)).toEqual({ kind: 'regress', penalty: 4 });
    expect(game.score(game.stone(id)!)).toBe(94);
    const reloaded = newGame(1, storage, clock).game;
    p = reloaded.stone(id)!.polish;
    expect(p.regressions).toBe(2);
    expect(reloaded.score(reloaded.stone(id)!)).toBe(94);
    expect(padOutcome(p, 0).kind).toBe('same');
    // cut and earlier damage are untouched
    expect(reloaded.stone(id)!.cut.facets).toHaveLength(8);
  });

  it('partial progress survives reload (save recovery)', () => {
    const { game, clock, id, storage } = cutStone();
    rubCircles(game, clock, id, 1);
    game.flush();
    const progress = game.stone(id)!.polish.progress;
    expect(progress).toBeGreaterThan(0);
    const reloaded = newGame(1, storage, clock).game;
    expect(reloaded.stone(id)!.polish.progress).toBeCloseTo(progress);
    expect(reloaded.stone(id)!.polish.coverage).toBe(game.stone(id)!.polish.coverage);
  });

  it('completion locks the result; a perfect run keeps every point of the ceiling', () => {
    const { game, clock, id } = cutStone(17, 70);
    for (let pad = 0; pad < 3; pad++) {
      if (pad > 0) expect(game.selectPad(id, pad).kind).toBe('advance');
      completePass(game, clock, id);
    }
    const s = game.stone(id)!;
    expect(s.stage).toBe('finished');
    expect(s.disposition).toBe('pending');
    expect(shineOf(s.polish)).toBe(1);
    expect(game.score(s)).toBe(100);
    expect(game.selectPad(id, 0).kind).toBe('locked');
    expect(game.rub(id, 1).progressed).toBe(false);
  });

  it('a badly cut gem still reaches 100% shine', () => {
    const env = newGame(19);
    const stone = mineStone(env.game, env.clock, 20);
    openShell(env.game, stone);
    env.game.chooseShape(stone.id, 'square');
    for (let i = 0; i < 4; i++) env.game.commitFacet(stone.id, 0);
    for (let pad = 0; pad < 3; pad++) {
      if (pad > 0) env.game.selectPad(stone.id, pad);
      const startPasses = env.game.stone(stone.id)!.polish.passes;
      for (let g = 0; g < 200 && env.game.stone(stone.id)!.polish.passes === startPasses; g++)
        env.game.rub(stone.id, 0.5);
    }
    const s = env.game.stone(stone.id)!;
    expect(shineOf(s.polish)).toBe(1);
    expect(env.game.score(s)).toBe(Math.max(0, s.maxScore - 16));
  });
});
