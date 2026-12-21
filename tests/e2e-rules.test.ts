import { describe, expect, it } from 'vitest';
import { buildShell } from '../src/core/shell';
import { gradeOf } from '../src/core/score';
import { sellPrice } from '../src/core/market';
import { loadSave, MemoryStorage, SAVE_KEY } from '../src/core/save';
import { gemPixelUnder, newGame, pixelOfPatch, seedFor } from './helpers';

describe('one stone, one score: the worked example', () => {
  it('63 taps -> 90/A, gem hit -> 85/A, two red facets -> 77/B, two regressions -> 71/B, ruby sells for 1245 once', () => {
    const seed = seedFor('ruby');
    const { game, clock, storage } = newGame(seed);
    game.mineTap(clock.now()); // first press starts the 10 s attempt (and expires as Extract unlocks)
    for (let i = 0; i < 63; i++) {
      clock.advance(150);
      game.mineTap(clock.now());
    }
    clock.t = game.mining.readyAt()!;
    const ex = game.extract(clock.now());
    if (!ex.ok) throw new Error('extract');
    const id = ex.stone.id;
    expect(ex.stone.species).toBe('ruby');
    expect([game.score(game.stone(id)!), gradeOf(game.score(game.stone(id)!))]).toEqual([90, 'A']);

    // Smash: open a patch over the gem, hit the exposed gem once, then clear the rest.
    const stone = game.stone(id)!;
    const layout = buildShell(stone.seed, stone.shell.variant);
    let gp = -1;
    for (let p = 0; p < layout.count && gp < 0; p++) if (gemPixelUnder(stone, p)) gp = p;
    const g = gemPixelUnder(stone, gp)!;
    expect(game.strike(id, g.x, g.y)).toMatchObject({ ok: true, target: { kind: 'rock' } });
    expect(game.strike(id, g.x, g.y)).toMatchObject({ ok: true, target: { kind: 'gem' }, damage: 5 });
    expect(game.score(game.stone(id)!)).toBe(85);
    for (let p = 0; p < layout.count; p++) {
      if (game.stone(id)!.shell.removed.includes(p)) continue;
      const px = pixelOfPatch(stone, p);
      game.strike(id, px.x, px.y);
    }
    expect(game.stone(id)!.stage).toBe('rough');
    expect([game.score(game.stone(id)!), gradeOf(85)]).toEqual([85, 'A']);

    // Cut: octagon, two red facets.
    game.chooseShape(id, 'octagon');
    for (let i = 0; i < 8; i++) {
      const z = game.zoneFor(game.stone(id)!);
      game.commitFacet(id, i === 2 || i === 5 ? 0 : z.perfectStart);
    }
    expect(game.score(game.stone(id)!)).toBe(77);
    expect(gradeOf(77)).toBe('B');

    // Polish with two backward grit changes.
    const pass = () => {
      const start = game.stone(id)!.polish.passes;
      while (game.stone(id)!.polish.passes === start) game.rub(id, 0.4);
    };
    pass();
    game.selectPad(id, 1);
    game.selectPad(id, 0); // mistake 1: -2
    pass();
    game.selectPad(id, 1);
    pass();
    game.selectPad(id, 2);
    game.selectPad(id, 1); // mistake 2 (3000 -> 1000): -4, back to 400
    expect(game.score(game.stone(id)!)).toBe(71);
    pass();
    game.selectPad(id, 1);
    pass();
    game.selectPad(id, 2);
    pass();
    const done = game.stone(id)!;
    expect(done.stage).toBe('finished');
    expect(game.score(done)).toBe(71);
    expect(gradeOf(71)).toBe('B');
    const bd = game.breakdown(done);
    expect(bd).toEqual({ ceiling: 90, byStage: { smash: 5, cut: 8, polish: 6 }, final: 71, grade: 'B' });

    // One price everywhere.
    expect(game.quote(done).sell).toBe(1245);
    expect(sellPrice('ruby', 71)).toBe(1245);

    // Sell exactly once.
    const coins = game.state.coins;
    const r1 = game.sell(id);
    const r2 = game.sell(id);
    expect(r1.ok && r1.coins).toBe(1245);
    expect(r2.ok).toBe(false);
    expect(game.state.coins).toBe(coins + 1245);
    expect(game.state.ledger.filter((l) => l.stoneId === id && l.kind === 'sell')).toHaveLength(1);

    // Reload: same everything.
    const again = newGame(1, storage, clock).game;
    expect(again.state.coins).toBe(coins + 1245);
    expect(again.stone(id)!.owner).toBe('merchant');
    expect(again.score(again.stone(id)!)).toBe(71);
  });
});

describe('save format', () => {
  it('recovers from a corrupt save without crashing and keeps a backup', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, '{"version":1,"coins":"lots"');
    const r = loadSave(storage, 1);
    expect(r.fresh).toBe(true);
    expect(r.notice).toMatch(/could not be read/);
    expect(storage.getItem(`${SAVE_KEY}.corrupt`)).toContain('lots');
  });

  it('persists after every committed change', () => {
    const { game, clock, storage } = newGame(3);
    const w0 = storage.writes;
    game.mineTap(clock.now());
    clock.advance(500);
    for (let i = 0; i < 20; i++) game.mineTap(clock.now());
    clock.advance(9_500);
    expect(game.extract(clock.now()).ok).toBe(true);
    expect(storage.writes).toBeGreaterThan(w0);
    const saved = JSON.parse(storage.getItem(SAVE_KEY)!);
    expect(Object.keys(saved.stones).length).toBe(Object.keys(game.state.stones).length);
  });
});
