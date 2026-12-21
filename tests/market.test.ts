import { describe, expect, it } from 'vitest';
import { buyPrice, sellPrice } from '../src/core/market';
import { SPECIES } from '../src/core/types';
import type { Game } from '../src/core/game';
import { mineStone, newGame, openShell, type FakeClock } from './helpers';

function finishGem(game: Game, clock: FakeClock, taps: number, reds = 0): string {
  const stone = mineStone(game, clock, taps);
  openShell(game, stone);
  game.chooseShape(stone.id, 'hexagon');
  for (let i = 0; i < 6; i++) {
    const z = game.zoneFor(game.stone(stone.id)!);
    game.commitFacet(stone.id, i < reds ? 0 : z.start);
  }
  for (let pad = 0; pad < 3; pad++) {
    if (pad > 0) game.selectPad(stone.id, pad);
    while (game.stone(stone.id)!.polish.passes === pad) game.rub(stone.id, 0.5);
  }
  return stone.id;
}

describe('pricing', () => {
  it('uses the agreed formula and example', () => {
    expect(sellPrice('ruby', 71)).toBe(362);
    expect(sellPrice('ruby', 100)).toBe(640);
    expect(sellPrice('amethyst', 0)).toBe(25);
    expect(buyPrice('ruby', 71)).toBe(Math.ceil(362 * 1.2));
  });

  it('never pays less for a higher score of the same species, and buying always costs more than selling', () => {
    for (const sp of SPECIES) {
      let last = -1;
      for (let s = 0; s <= 100; s++) {
        const p = sellPrice(sp, s);
        expect(p).toBeGreaterThanOrEqual(last);
        expect(buyPrice(sp, s)).toBeGreaterThan(p);
        last = p;
      }
    }
  });
});

describe('trading', () => {
  it('starts with 500 coins and a small merchant stock of finished gems with unique ids', () => {
    const { game } = newGame();
    expect(game.state.coins).toBe(500);
    const stock = game.stock();
    expect(stock.length).toBeGreaterThanOrEqual(4);
    expect(new Set(stock.map((s) => s.id)).size).toBe(stock.length);
    for (const s of stock) {
      expect(s.stage).toBe('finished');
      expect(s.cut.shape).not.toBeNull();
    }
  });

  it('refuses a purchase without enough coins and changes nothing', () => {
    const { game } = newGame();
    game.state.coins = 10;
    const item = game.stock()[0]!;
    const before = JSON.stringify(game.state);
    const r = game.buy(item.id);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(game.state)).toBe(before);
  });

  it('buying then selling the same gem loses coins; double sells credit once', () => {
    const { game } = newGame();
    game.state.coins = 5000;
    const item = game.stock()[0]!;
    const q = game.quote(item);
    const b = game.buy(item.id);
    expect(b.ok && b.coins).toBe(-q.buy);
    expect(game.state.coins).toBe(5000 - q.buy);
    expect(game.stone(item.id)!.owner).toBe('player');
    expect(game.stone(item.id)!.stage).toBe('finished');
    expect(game.collection().map((s) => s.id)).toContain(item.id);
    const s1 = game.sell(item.id);
    const s2 = game.sell(item.id); // rapid double click
    expect(s1.ok && s1.coins).toBe(q.sell);
    expect(s2.ok).toBe(false);
    expect(game.state.coins).toBe(5000 - q.buy + q.sell);
    expect(game.state.coins).toBeLessThan(5000);
    // and buying it straight back costs more than it paid
    const b2 = game.buy(item.id);
    expect(b2.ok && -b2.coins).toBeGreaterThan(q.sell);
  });

  it('keep and sell are mutually exclusive for a pending finish', () => {
    const { game, clock } = newGame(23);
    const id = finishGem(game, clock, 60);
    expect(game.stone(id)!.disposition).toBe('pending');
    const coins = game.state.coins;
    const sold = game.sell(id);
    expect(sold.ok).toBe(true);
    expect(game.keep(id).ok).toBe(false);
    expect(game.state.coins).toBe(coins + (sold.ok ? sold.coins : 0));
    const id2 = finishGem(game, clock, 60);
    expect(game.keep(id2).ok).toBe(true);
    expect(game.keep(id2).ok).toBe(false);
    expect(game.collection().map((s) => s.id)).toContain(id2);
  });

  it('prices gems of one species by their own scores', () => {
    const { game, clock } = newGame(29);
    const a = finishGem(game, clock, 70, 0);
    const b = finishGem(game, clock, 70, 3);
    const sa = game.stone(a)!;
    const sb = game.stone(b)!;
    // same species is not guaranteed, so compare against the formula per gem
    expect(game.quote(sa).sell).toBe(sellPrice(sa.species, 100));
    expect(game.quote(sb).sell).toBe(sellPrice(sb.species, 88));
    expect(game.quote(sb).score).toBe(88);
  });

  it('reload after trading restores coins, owners and ids without duplicates', () => {
    const { game, clock, storage } = newGame(31);
    game.state.coins = 3000;
    const item = game.stock()[1]!;
    game.buy(item.id);
    const id = finishGem(game, clock, 50);
    game.sell(id);
    const snapshot = JSON.stringify(game.state);
    const again = newGame(1, storage, clock).game;
    expect(JSON.stringify(again.state)).toBe(snapshot);
    const ids = Object.keys(again.state.stones);
    expect(new Set(ids).size).toBe(ids.length);
    expect(again.stone(item.id)!.owner).toBe('player');
    expect(again.stone(id)!.owner).toBe('merchant');
  });

  it('respects collection capacity for keep and buy', () => {
    const { game, clock } = newGame(37);
    game.state.coins = 1e6;
    let guard = 0;
    while (game.capacityLeft() > 0 && guard++ < 100) {
      const s = game.stock()[0]!;
      expect(game.buy(s.id).ok).toBe(true);
    }
    expect(game.buy(game.stock()[0]!.id)).toMatchObject({ ok: false, reason: 'full' });
    const id = finishGem(game, clock, 40);
    expect(game.keep(id)).toMatchObject({ ok: false, reason: 'full' });
    expect(game.sell(id).ok).toBe(true);
  });
});
