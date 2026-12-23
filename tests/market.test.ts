import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { buyPrice, sellPrice } from '../src/core/market';
import { mulberry32, pickWeighted } from '../src/core/rng';
import { SPECIES, type Species } from '../src/core/types';
import type { Game } from '../src/core/game';
import { rareLabel } from '../src/ui/views/names';
import { mineStone, newGame, openShell, type FakeClock } from './helpers';

function finishGem(game: Game, clock: FakeClock, taps: number, reds = 0): string {
  const stone = mineStone(game, clock, taps);
  openShell(game, stone);
  game.chooseShape(stone.id, 'hexagon');
  for (let i = 0; i < 6; i++) {
    const z = game.zoneFor(game.stone(stone.id)!);
    game.commitFacet(stone.id, i < reds ? 0 : z.perfectStart);
  }
  for (let pad = 0; pad < 3; pad++) {
    if (pad > 0) game.selectPad(stone.id, pad);
    while (game.stone(stone.id)!.polish.passes === pad) game.rub(stone.id, 0.5);
  }
  return stone.id;
}

describe('pricing', () => {
  it('uses the agreed formula and example', () => {
    expect(sellPrice('ruby', 71)).toBe(1245);
    expect(sellPrice('ruby', 100)).toBe(2200);
    expect(sellPrice('amethyst', 0)).toBe(14);
    expect(buyPrice('ruby', 71)).toBe(Math.ceil(1245 * 1.2));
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

  it('always has gems of its own, however many the player sells', () => {
    const { game, clock } = newGame(41);
    const { stock, buyBack } = BALANCE.market;
    const own = () => game.stock().filter((s) => s.origin !== 'mined' && !s.resold);
    expect(own()).toHaveLength(stock);
    let last = own().map((s) => s.id);
    const sold: string[] = [];
    for (let i = 0; i < 12; i++) {
      clock.advance(1000);
      const id = finishGem(game, clock, 20);
      game.sell(id);
      sold.push(id);
      const now = own().map((s) => s.id);
      expect(now).toHaveLength(stock);
      // something new after every sale, and the rest is still there
      expect(now.filter((x) => !last.includes(x))).toHaveLength(1);
      last = now;
      // the last gems sold can be bought back, the one before is gone for good
      expect(game.stock().map((s) => s.id).filter((x) => sold.includes(x)).sort()).toEqual(sold.slice(-buyBack).sort());
      expect(game.stock()).toHaveLength(stock + Math.min(sold.length, buyBack));
    }
  });

  it('a gem that was bought and sold again is a buy-back too', () => {
    const { game } = newGame(43);
    game.state.coins = 99_999;
    const gem = game.stock()[0]!;
    game.buy(gem.id);
    expect(game.stock()).toHaveLength(BALANCE.market.stock);
    game.sell(gem.id);
    expect(game.stock()).toHaveLength(BALANCE.market.stock + 1);
    expect(game.stock().map((s) => s.id)).toContain(gem.id);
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

describe('rarity', () => {
  const w = BALANCE.rarity;
  const total = SPECIES.reduce((a, s) => a + w[s], 0);

  it('gives every species a chance, and the dearest stones are the rarest', () => {
    expect(total).toBe(1000);
    for (const s of SPECIES) expect(w[s]).toBeGreaterThan(0);
    const byPrice = [...SPECIES].sort((a, b) => BALANCE.market.base[b] - BALANCE.market.base[a]);
    // the five most valuable stones are the five rarest
    const rarest = [...SPECIES].sort((a, b) => w[a] - w[b]).slice(0, 5);
    expect(new Set(byPrice.slice(0, 5))).toEqual(new Set(rarest));
    expect(byPrice[0]).toBe('pinkdiamond');
    expect(w.diamond).toBeLessThan(w.sapphire);
    expect(w.ruby).toBeLessThan(w.emerald);
  });

  it('tags the pink diamond as ultra rare and the next rarest as very rare', () => {
    const rarestOf = (list: readonly Species[]) => {
      const min = Math.min(...list.map((s) => w[s]));
      return list.filter((s) => w[s] === min).sort();
    };
    expect([...BALANCE.ultraRare]).toEqual(['pinkdiamond']);
    expect(rarestOf(SPECIES)).toEqual(['pinkdiamond']);
    expect([...BALANCE.veryRare].sort()).toEqual(['diamond', 'ruby']);
    expect(rarestOf(SPECIES.filter((s) => s !== 'pinkdiamond'))).toEqual(['diamond', 'ruby']);
    // about one stone in 500, and several times rarer than a ruby
    expect(w.pinkdiamond / total).toBeCloseTo(0.002);
    expect(w.ruby / w.pinkdiamond).toBeGreaterThan(5);
    for (const s of SPECIES) expect([rareLabel(s), s]).toEqual([s === 'pinkdiamond' ? 'Ultra rare' : s === 'ruby' || s === 'diamond' ? 'Very rare' : null, s]);
  });

  it('keeps the average stone worth about what it was when every species was equally common', () => {
    const avg = SPECIES.reduce((a, s) => a + (w[s] / total) * BALANCE.market.base[s], 0);
    expect(avg).toBeGreaterThan(170);
    expect(avg).toBeLessThan(190);
  });

  it('draws species in proportion to their weights', () => {
    const rng = mulberry32(12345);
    const n = 200_000;
    const seen = Object.fromEntries(SPECIES.map((s) => [s, 0])) as Record<Species, number>;
    for (let i = 0; i < n; i++) seen[pickWeighted(rng, SPECIES, w)]++;
    for (const s of SPECIES) expect(Math.abs(seen[s] / n - w[s] / total)).toBeLessThan(0.004);
  });

  it('mined stones and the merchant both follow it', () => {
    const { game, clock } = newGame(5);
    const mined: Species[] = [];
    for (let i = 0; i < 300; i++) mined.push(mineStone(game, clock, 5).species);
    const common = mined.filter((s) => w[s] >= 60).length;
    const veryRare = mined.filter((s) => w[s] <= 13).length;
    expect(common).toBeGreaterThan(veryRare * 5);
    const stocked = game.stock().map((s) => s.species);
    expect(stocked.length).toBeGreaterThan(0);
  });
});
