import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { stepGrade } from '../src/core/cut';
import { heatOf, heatStep, heatZone, newSmelt, runFurnace, smeltDone, smeltLoss } from '../src/core/furnace';
import { STAGE_FOR, stepOf } from '../src/core/forge';
import { sellPrice } from '../src/core/market';
import { castingPrice, ITEM_INFO, METAL_INFO, metalLeft, metalPrice, orePrice, oreSellPrice } from '../src/core/metal';
import { mulberry32 } from '../src/core/rng';
import { loadSave, MemoryStorage, readSave, SAVE_KEY, SAVE_VERSION } from '../src/core/save';
import { barsFor, settingFactor, settingStep, settingZone } from '../src/core/setting';
import { buildOre } from '../src/core/shell';
import { shakeOf, SieveTracker } from '../src/core/sieve';
import { ITEMS, METALS, METHODS, ORE_GRADES, ORE_STAGES, type Metal, type SettingStyle } from '../src/core/types';
import { buyLump, finishedGem, lumpPixels, newGame, smeltLot, workLot } from './helpers';

describe('buying ore', () => {
  it('stocks a full shelf with something cheap on it, at every seed', () => {
    for (let seed = 1; seed < 60; seed++) {
      const { game } = newGame(seed);
      const offers = game.forge.offers();
      expect(offers).toHaveLength(BALANCE.ore.stock);
      expect(offers.filter((o) => orePrice(o) <= 60).length).toBeGreaterThanOrEqual(1);
      for (const o of offers) {
        expect(o.metalIn).toBe(Math.round(o.size * BALANCE.ore.gradeShare[o.grade]));
        expect(o.size).toBeGreaterThanOrEqual(BALANCE.ore.sizeMin);
        expect(o.size).toBeLessThanOrEqual(BALANCE.ore.sizeMax);
      }
    }
  });

  it('a better grade holds more metal and costs more', () => {
    const { game } = newGame();
    const lumps = ORE_GRADES.map((g) => buyLump(game, 'silver', g));
    for (let i = 1; i < lumps.length; i++) {
      expect(metalLeft(lumps[i - 1]!)).toBeGreaterThan(metalLeft(lumps[i]!));
      expect(orePrice(lumps[i - 1]!)).toBeGreaterThan(orePrice(lumps[i]!));
    }
  });

  it('takes the coins once, refuses without enough of them, and refills the shelf', () => {
    const { game } = newGame();
    const o = game.forge.offers()[0]!;
    const price = orePrice(o);
    game.state.coins = price - 1;
    expect(game.forge.buyOre(o.id)).toMatchObject({ ok: false, reason: 'funds' });
    expect(game.state.coins).toBe(price - 1);
    game.state.coins = price;
    expect(game.forge.buyOre(o.id).ok).toBe(true);
    expect(game.forge.buyOre(o.id)).toMatchObject({ ok: false, reason: 'not-listed' });
    expect(game.state.coins).toBe(0);
    expect(game.forge.offers()).toHaveLength(BALANCE.ore.stock);
    expect(game.forge.current('crush')!.id).toBe(o.id);
  });
});

describe('selling ore', () => {
  it('always pays less than the ore cost, whatever it is and however far along', () => {
    const { game } = newGame();
    for (const metal of METALS)
      for (const grade of ORE_GRADES)
        for (const size of [BALANCE.ore.sizeMin, BALANCE.ore.sizeMax]) {
          const lot = buyLump(game, metal, grade, size);
          for (const stage of ORE_STAGES) {
            workLot(game, lot, stage);
            const pays = oreSellPrice(lot);
            expect(pays, `${metal} ${grade} ${stage}`).toBeGreaterThanOrEqual(1);
            expect(pays, `${metal} ${grade} ${stage}`).toBeLessThan(lot.boughtFor!);
          }
          // careful work keeps its price, and smelting it is worth far more
          expect(oreSellPrice(lot)).toBe(Math.max(1, Math.floor(((BALANCE.market.metal[metal] * lot.metalIn) / 1000) * BALANCE.ore.priceShare * BALANCE.ore.sellShare)));
          expect(oreSellPrice(lot)).toBeLessThan(metalPrice(metal, metalLeft(lot)));
          expect(game.forge.sellOre(lot.id).ok).toBe(true);
        }
  });

  it('pays only for the metal that is still in it', () => {
    const { game } = newGame();
    const lot = buyLump(game, 'gold', 'A');
    const whole = oreSellPrice(lot);
    workLot(game, lot, 'sifted');
    game.forge.separate(lot.id, 'magnet'); // wrong for gold: 75% gone
    expect(oreSellPrice(lot)).toBeLessThanOrEqual(Math.ceil(whole * 0.25));
    lot.lost.smelt = lot.metalIn;
    expect(oreSellPrice(lot)).toBe(1);
  });

  it('sells once, only what is yours, and the bench goes on with the next lot', () => {
    const { game } = newGame();
    const [a, b] = [buyLump(game, 'silver'), buyLump(game, 'iron')];
    game.setActive('crush', a.id);
    game.setActive('collection', a.id);
    const { coins, stats } = game.state;
    const [pays, sold] = [oreSellPrice(a), stats.sold];
    expect(game.forge.sellOre(a.id)).toEqual({ ok: true, coins: pays });
    expect(game.forge.sellOre(a.id)).toMatchObject({ ok: false, reason: 'missing' });
    expect(game.state.coins).toBe(coins + pays);
    expect(game.state.stats.sold).toBe(sold + 1);
    expect(game.state.active.collection).toBeNull();
    expect(game.state.ledger.at(-1)).toMatchObject({ kind: 'sell', stoneId: a.id, coins: pays });
    expect(game.forge.lots()).toEqual([b]);
    expect(game.forge.current('crush')).toBe(b);
    const offer = game.forge.offers()[0]!;
    expect(game.forge.sellOre(offer.id)).toMatchObject({ ok: false, reason: 'missing' });
    expect(game.forge.offers()).toHaveLength(BALANCE.ore.stock);
    expect(readSave(JSON.stringify(game.state))).toMatchObject({ ok: true, damaged: false });
  });
});

describe('choosing the next ore', () => {
  it('any lot that waits at a bench can go on it, however many there are', () => {
    const { game } = newGame();
    for (const [step, stage] of Object.entries(STAGE_FOR) as [keyof typeof STAGE_FOR, (typeof STAGE_FOR)[keyof typeof STAGE_FOR]][]) {
      const lots = Array.from({ length: 9 }, () => buyLump(game, 'copper'));
      for (const l of lots) workLot(game, l, stage);
      expect(game.forge.queue(step)).toHaveLength(9);
      for (const l of lots) {
        expect(stepOf(l)).toBe(step);
        game.setActive(step, l.id);
        expect(game.forge.current(step)).toBe(l);
      }
    }
  });
});

describe('crushing', () => {
  it('one blow turns one whole area into gravel; the lump takes about ten', () => {
    const { game } = newGame();
    const lot = buyLump(game, 'iron');
    const px = lumpPixels(lot);
    expect(px.length).toBeGreaterThanOrEqual(7);
    expect(px.length).toBeLessThanOrEqual(12);
    px.forEach((p, i) => {
      const r = game.forge.crush(lot.id, p.x, p.y);
      expect(r).toMatchObject({ ok: true, target: 'rock', patch: i, lost: 0, finished: i === px.length - 1 });
    });
    expect(lot.stage).toBe('gravel');
    expect(metalLeft(lot)).toBe(lot.metalIn);
    expect(game.forge.crush(lot.id, px[0]!.x, px[0]!.y).ok).toBe(false);
  });

  it('hitting gravel scatters a little metal, up to a limit; empty space does nothing', () => {
    const { game } = newGame();
    const lot = buyLump(game, 'iron');
    const p = lumpPixels(lot)[0]!;
    expect(game.forge.crush(lot.id, 0, 0)).toMatchObject({ ok: true, target: 'empty' });
    expect(game.forge.crush(lot.id, -3, 99)).toMatchObject({ ok: true, target: 'empty' });
    game.forge.crush(lot.id, p.x, p.y);
    expect(metalLeft(lot)).toBe(lot.metalIn);
    expect(game.forge.crush(lot.id, p.x, p.y)).toMatchObject({ target: 'gravel', lost: lot.metalIn * BALANCE.crush.scatter });
    for (let i = 0; i < 50; i++) game.forge.crush(lot.id, p.x, p.y);
    expect(metalLeft(lot)).toBe(Math.round(lot.metalIn * (1 - BALANCE.crush.maxLoss)));
  });

  it('splits every ore shape into areas that are big enough to hit', () => {
    for (let seed = 0; seed < 40; seed++)
      for (let v = 0; v < 3; v++) {
        const l = buildOre(seed * 977, v);
        expect(Math.min(...l.area)).toBeGreaterThanOrEqual(BALANCE.smash.minPatchArea);
      }
  });
});

describe('grinding', () => {
  it('gravel becomes dust after three passes, and nothing is lost', () => {
    const { game } = newGame();
    const lot = buyLump(game, 'iron');
    workLot(game, lot, 'gravel');
    let passes = 0;
    let travel = 0;
    while (lot.stage === 'gravel') {
      if (game.forge.grind(lot.id, 0.25, [{ x: 10, y: 12 }]).passDone) passes++;
      travel += 0.25;
    }
    expect(passes).toBe(BALANCE.grind.passes);
    expect(travel).toBe(BALANCE.grind.passes * BALANCE.grind.passWidths);
    expect(lot.stage).toBe('dust');
    expect(metalLeft(lot)).toBe(lot.metalIn);
  });
});

/** Shake from side to side at `hz`, `swing` sieve widths each way, sampled at 60 Hz. */
function shake(game: ReturnType<typeof newGame>['game'], id: string, hz: number, swing: number, maxMs = 60_000): number {
  const t = new SieveTracker();
  t.start(0, 0);
  for (let ms = 16; ms < maxMs; ms += 16) if (game.forge.sift(id, t.move((swing / 2) * Math.sin((ms / 1000) * hz * 2 * Math.PI), ms)).finished) return ms;
  return maxMs;
}

describe('sieving', () => {
  const run = (hz: number, swing = 0.8) => {
    const { game } = newGame();
    const lot = buyLump(game, 'iron');
    workLot(game, lot, 'dust');
    const ms = shake(game, lot.id, hz, swing);
    return { lot, ms, kept: metalLeft(lot) / lot.metalIn };
  };

  it('a quick, even shake is fast and loses nothing', () => {
    for (const hz of [1.6, 2, 2.4]) {
      const r = run(hz);
      expect(r.lot.stage, `${hz} Hz`).toBe('sifted');
      expect(r.kept, `${hz} Hz`).toBeGreaterThan(0.97);
      expect(r.ms).toBeLessThan(10_000);
    }
  });

  it('a slow shake loses nothing but takes several times as long', () => {
    const slow = run(0.6);
    expect(slow.kept).toBe(1);
    expect(slow.ms).toBeGreaterThan(run(2).ms * 3);
  });

  it('shaking too hard throws dust off, more the harder it goes, but never everything', () => {
    const hard = run(4.5);
    const wild = run(9);
    expect(hard.kept).toBeLessThan(0.75);
    expect(wild.kept).toBeLessThanOrEqual(hard.kept);
    expect(wild.kept).toBeGreaterThanOrEqual(1 - BALANCE.sieve.maxLoss - 0.001);
  });

  it('a single jump, a pause or several samples at one instant do not count as shaking hard', () => {
    const t = new SieveTracker();
    t.start(0, 0);
    expect(t.move(0.3, 0)).toEqual({ travel: 0, spill: 0 });
    expect(t.move(0.05, 16).spill).toBe(0);
    expect(shakeOf(t.speed(1000))).toBe('slow');
    t.end();
    expect(t.move(5, 2000)).toEqual({ travel: 0, spill: 0 });
  });
});

describe('separating', () => {
  it('each metal has one right method, and every method has a use', () => {
    expect(METAL_INFO.gold.method).toBe('pan');
    expect(METAL_INFO.iron.method).toBe('magnet');
    expect(METAL_INFO.copper.method).toBe('froth');
    for (const m of METHODS) expect(METALS.some((x) => METAL_INFO[x].method === m)).toBe(true);
  });

  it('the right one keeps all the metal, a wrong one loses most of it, and there is no second try', () => {
    for (const metal of METALS)
      for (const method of METHODS) {
        const { game } = newGame();
        const lot = buyLump(game, metal);
        workLot(game, lot, 'sifted');
        const right = METAL_INFO[metal].method === method;
        expect(game.forge.separate(lot.id, method)).toMatchObject({ ok: true, right });
        expect(metalLeft(lot)).toBe(Math.round(lot.metalIn * (right ? 1 : 1 - BALANCE.separate.wrongLoss)));
        expect(game.forge.separate(lot.id, METAL_INFO[metal].method).ok).toBe(false);
      }
  });
});

/**
 * A player at the bellows: sees the bar `delay` ms late and blows when the marker is
 * below the middle of the green. Returns the share of metal kept.
 */
function playFurnace(metal: Metal, delay: number, noise = 0, seed = 1): { kept: number; ms: number } {
  const s = newSmelt();
  const rng = mulberry32(seed);
  const z = heatZone(metal);
  const aim = (z.start + z.end + 1) / 2 / BALANCE.smelt.steps;
  const seen: number[] = [];
  let ms = 0;
  let hold = true;
  while (!smeltDone(s) && ms < 120_000) {
    seen.push(s.temp);
    const old = seen[Math.max(0, seen.length - 1 - Math.round(delay / 16))]!;
    hold = old + (rng() - 0.5) * noise < aim;
    runFurnace(s, metal, hold, 16);
    ms += 16;
  }
  return { kept: 1 - smeltLoss(s), ms };
}

describe('smelting', () => {
  it('the green zone sits at the melting point of each metal and fits on the bar', () => {
    for (const m of METALS) {
      const z = heatZone(m);
      expect(z.end).toBeLessThan(BALANCE.smelt.steps - 1);
      expect(heatOf(m, (z.start + 0.5) / BALANCE.smelt.steps)).toBe('green');
      expect(heatOf(m, (z.start - 0.5) / BALANCE.smelt.steps)).toBe('cold');
      expect(heatOf(m, (z.end + 1.5) / BALANCE.smelt.steps)).toBe('hot');
    }
    expect(heatZone('platinum').start).toBeGreaterThan(heatZone('iron').start);
    expect(heatZone('iron').start).toBeGreaterThan(heatZone('silver').start);
  });

  it('air heats, letting go cools, and the clock waits for the green', () => {
    const s = newSmelt();
    runFurnace(s, 'copper', true, 1000);
    expect(s.temp).toBeGreaterThan(0.1);
    expect([s.lit, s.ms, s.outMs]).toEqual([false, 0, 0]);
    const hot = s.temp;
    runFurnace(s, 'copper', false, 2500);
    expect(s.temp).toBeLessThan(hot);
  });

  it('runs for 10 seconds, and holding on or letting go for good costs about a fifth of the metal', () => {
    for (const m of METALS) {
      const s = newSmelt();
      let ms = 0;
      while (!smeltDone(s) && ms < 90_000) {
        runFurnace(s, m, true, 16);
        ms += 16;
      }
      expect(s.ms).toBe(10_000);
      expect(smeltLoss(s), `${m}: button held down`).toBeGreaterThan(0.2);
      const q = newSmelt();
      while (!q.lit) runFurnace(q, m, true, 16);
      runFurnace(q, m, false, 60_000);
      expect(smeltLoss(q), `${m}: let go for good`).toBeGreaterThan(0.2);
    }
  });

  it('can be held in the green by a person, for every metal; slow reactions cost metal', () => {
    for (const m of METALS) {
      const good = playFurnace(m, 220, 0.03);
      expect(good.kept, `${m}: normal reactions`).toBeGreaterThan(0.95);
      expect(good.ms).toBeLessThan(16_000);
      expect(playFurnace(m, 750, 0.05).kept, `${m}: slow reactions`).toBeLessThan(good.kept);
    }
  });

  it('gives the same result in small or large time steps', () => {
    const a = newSmelt();
    const b = newSmelt();
    for (let i = 0; i < 100; i++) runFurnace(a, 'gold', i % 3 === 0, 50);
    for (let i = 0; i < 500; i++) runFurnace(b, 'gold', Math.floor(i / 5) % 3 === 0, 10);
    expect(heatStep(a.temp)).toBe(heatStep(b.temp));
    expect(a.temp).toBeCloseTo(b.temp, 6);
  });

  it('pours the metal into the crucible, once, and brings fresh ore to the market', () => {
    const { game } = newGame();
    const lot = buyLump(game, 'copper', 'A');
    workLot(game, lot, 'concentrate');
    const before = game.forge.offers().map((o) => o.id);
    const got = smeltLot(game, lot);
    expect(got).toBeGreaterThan(lot.metalIn * 0.9);
    expect(got).toBeLessThanOrEqual(lot.metalIn);
    expect(game.forge.molten('copper')).toBe(got);
    expect(game.forge.lot(lot.id)).toBeNull();
    expect(game.forge.blow(lot.id, true, 16)).toMatchObject({ finished: false, got: 0 });
    expect(game.forge.molten('copper')).toBe(got);
    const after = game.forge.offers().map((o) => o.id);
    expect(after).toHaveLength(BALANCE.ore.stock);
    expect(before.filter((id) => !after.includes(id))).toHaveLength(BALANCE.ore.turnover);
  });
});

describe('casting', () => {
  it('every item needs its volume of metal and leaves the rest in the crucible', () => {
    for (const item of ITEMS) {
      const { game } = newGame();
      const need = ITEM_INFO[item].volume;
      game.state.crucible.gold = need - 1;
      expect(game.forge.cast('gold', item)).toMatchObject({ ok: false, reason: 'metal' });
      expect(game.forge.molten('gold')).toBe(need - 1);
      game.state.crucible.gold = need + 25;
      const r = game.forge.cast('gold', item);
      expect(r.ok && r.piece).toMatchObject({ item, metal: 'gold', volume: need });
      expect(r.ok && r.piece!.slots.length).toBe(ITEM_INFO[item].slots);
      expect(game.forge.molten('gold')).toBe(25);
      expect(game.forge.cast('silver', item).ok).toBe(false);
    }
  });

  it('ingots take any amount, sell for the metal price, and melt back without loss', () => {
    const { game } = newGame();
    game.state.crucible.silver = 1234;
    for (const bad of [0, -5, 1235, NaN]) expect(game.forge.cast('silver', 'ingot', bad).ok).toBe(false);
    const a = game.forge.cast('silver', 'ingot', 1);
    const b = game.forge.cast('silver', 'ingot', 500);
    const c = game.forge.cast('silver', 'ingot');
    if (!a.ok || !b.ok || !c.ok) throw new Error('cast');
    expect([a.ingot!.volume, b.ingot!.volume, c.ingot!.volume]).toEqual([1, 500, 733]);
    expect(game.forge.molten('silver')).toBe(0);
    const coins = game.state.coins;
    expect(game.forge.sellIngot(b.ingot!.id)).toEqual({ ok: true, coins: metalPrice('silver', 500) });
    expect(game.forge.sellIngot(b.ingot!.id).ok).toBe(false);
    expect(game.state.coins).toBe(coins + 35);
    expect(game.forge.meltIngot(c.ingot!.id)).toMatchObject({ ok: true, volume: 733 });
    expect(game.forge.meltIngot(c.ingot!.id).ok).toBe(false);
    expect(game.forge.molten('silver')).toBe(733);
    expect(game.forge.cast('silver', 'ring').ok).toBe(true);
  });

  it('several ingots of one metal add up to a bigger piece', () => {
    const { game } = newGame();
    for (let i = 0; i < 2; i++) {
      game.state.crucible.iron = 4000;
      game.forge.cast('iron', 'ingot');
    }
    expect(game.forge.cast('iron', 'crown').ok).toBe(false);
    for (const i of game.forge.ingots()) game.forge.meltIngot(i.id);
    expect(game.forge.cast('iron', 'crown').ok).toBe(true);
  });

  it('jewellery is worth more than the metal in it', () => {
    for (const metal of METALS)
      for (const item of ITEMS) {
        const { volume } = ITEM_INFO[item];
        expect(castingPrice({ metal, item, volume })).toBeGreaterThan(metalPrice(metal, volume));
      }
  });
});

describe('setting gems', () => {
  const setup = (item: 'ring' | 'earrings' = 'ring') => {
    const g = newGame();
    g.game.state.crucible.gold = 5000;
    const r = g.game.forge.cast('gold', item);
    if (!r.ok) throw new Error('cast');
    return { ...g, piece: r.piece!, gem: finishedGem(g.game, g.clock) };
  };

  it('prongs take four bars, flush takes one', () => {
    for (const [style, n] of [['prong', 4], ['flush', 1]] as const) {
      const { game, piece, gem } = setup();
      const base = game.forge.piecePrice(piece);
      const price = sellPrice(gem.species, game.score(gem));
      for (let i = 0; i < n; i++) {
        const z = settingZone(piece, 0, style, i);
        const r = game.forge.setBar(piece.id, 0, gem.id, style, z.perfectStart);
        expect(r).toMatchObject({ ok: true, grade: 'perfect', slotDone: i === n - 1 });
      }
      expect(game.forge.setBar(piece.id, 0, gem.id, style, 10).ok).toBe(false);
      const factor = 1 + n * BALANCE.set.effect[style].perfect;
      expect(settingFactor(piece.slots[0]!)).toBeCloseTo(factor);
      expect(game.forge.piecePrice(piece)).toBe(base + Math.round(price * factor));
      expect(game.forge.settable()).toHaveLength(0);
    }
  });

  it('the first bar locks the gem in: it leaves the collection and cannot be sold or used again', () => {
    const { game, piece, gem } = setup('earrings');
    game.keep(gem.id);
    game.forge.setBar(piece.id, 0, gem.id, 'prong', 0);
    expect(gem.disposition).toBe('set');
    expect(game.collection()).toHaveLength(0);
    expect(game.sell(gem.id)).toMatchObject({ ok: false, reason: 'set' });
    expect(game.forge.setBar(piece.id, 1, gem.id, 'prong', 0)).toMatchObject({ ok: false, reason: 'busy' });
    expect(game.forge.sellPiece(piece.id)).toMatchObject({ ok: false, reason: 'busy' });
    for (let i = 0; i < 3; i++) game.forge.setBar(piece.id, 0, 'ignored', 'flush', 0);
    expect(piece.slots[0]).toMatchObject({ stoneId: gem.id, style: 'prong', bars: ['rough', 'rough', 'rough', 'rough'] });
    expect(game.forge.setBar(piece.id, 1, gem.id, 'prong', 0)).toMatchObject({ ok: false, reason: 'gem' });
  });

  it('selling a piece pays for metal, work and gems, and takes the gems along', () => {
    const { game, piece, gem } = setup();
    for (let i = 0; i < 4; i++) game.forge.setBar(piece.id, 0, gem.id, 'prong', settingZone(piece, 0, 'prong', i).perfectStart);
    const price = game.forge.piecePrice(piece);
    const coins = game.state.coins;
    expect(game.forge.sellPiece(piece.id)).toEqual({ ok: true, coins: price });
    expect(game.forge.sellPiece(piece.id).ok).toBe(false);
    expect(game.state.coins).toBe(coins + price);
    expect(game.stone(gem.id)).toBeNull();
  });

  it('an empty slot is fine: the piece can be sold, or set later', () => {
    const { game, piece } = setup();
    expect(game.forge.settable().map((p) => p.id)).toEqual([piece.id]);
    expect(game.forge.piecePrice(piece)).toBe(castingPrice(piece));
    expect(game.forge.sellPiece(piece.id).ok).toBe(true);
  });

  /** Share of perfect, okay and rough releases for a player whose timing is off by `sd` ms (normal). */
  function odds(style: SettingStyle | 'cut', sd: number) {
    const rng = mulberry32(11);
    const spec = style === 'cut' ? BALANCE.cut : BALANCE.set[style];
    const n = { perfect: 0, okay: 0, rough: 0 };
    for (let i = 0; i < 4000; i++) {
      const piece = { seed: i * 7919 };
      const st: SettingStyle = style === 'cut' ? 'prong' : style;
      const z = style === 'cut' ? { start: 10, perfectStart: 10 + spec.okaySteps, end: 9 + spec.zoneSteps } : settingZone(piece, 0, st, i % barsFor(st));
      const aim = ((z.perfectStart + z.end + 1) / 2 / spec.steps) * spec.sweepMs;
      const g = Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
      const step = Math.floor(Math.max(0, (aim + g * sd) / spec.sweepMs) * spec.steps);
      if (style !== 'cut') expect(settingStep(st, aim)).toBe(Math.floor((aim / spec.sweepMs) * spec.steps));
      n[stepGrade(step, z)]++;
    }
    return { perfect: n.perfect / 4000, rough: n.rough / 4000 };
  }

  it('prongs are easier than cutting a facet, flush is far harder', () => {
    for (const sd of [35, 60]) {
      const prong = odds('prong', sd);
      const cut = odds('cut', sd);
      const flush = odds('flush', sd);
      expect(prong.perfect).toBeGreaterThan(cut.perfect);
      expect(prong.rough).toBeLessThan(cut.rough);
      expect(flush.perfect).toBeLessThan(cut.perfect * 0.75);
      expect(flush.rough).toBeGreaterThan(cut.rough * 2);
    }
  });

  it('flush adds more to a gem than prongs do, misses included', () => {
    const gain = (style: SettingStyle, sd: number) => {
      const { perfect, rough } = odds(style, sd);
      const e = BALANCE.set.effect[style];
      return barsFor(style) * (perfect * e.perfect + (1 - perfect - rough) * e.okay + rough * e.rough);
    };
    for (const sd of [20, 35, 60]) expect(gain('flush', sd), `timing off by ${sd} ms`).toBeGreaterThan(gain('prong', sd) * 1.1);
    // even an okay rim beats four perfect prongs; a miss still costs
    expect(BALANCE.set.effect.flush.okay).toBeGreaterThan(barsFor('prong') * BALANCE.set.effect.prong.perfect);
    expect(BALANCE.set.effect.flush.rough).toBeLessThan(0);
  });
});

describe('saves with metal in them', () => {
  it('a version 1 save keeps its coins and gems and gains an empty forge', () => {
    const { game, storage } = newGame(5);
    const old = JSON.parse(JSON.stringify(game.state));
    old.version = 1;
    for (const k of ['ores', 'crucible', 'ingots', 'pieces']) delete old[k];
    old.active = { smash: null, cut: null, polish: null, collection: null };
    old.stats = { totalTaps: 9, extracted: 1, sold: 2, bought: 3 };
    old.coins = 777;
    storage.setItem(SAVE_KEY, JSON.stringify(old));
    const r = loadSave(storage, 1);
    expect([r.fresh, r.notice, r.data.version, r.data.coins]).toEqual([false, null, SAVE_VERSION, 777]);
    expect(r.data.stones).toEqual(old.stones);
    expect(r.data.stats).toEqual({ totalTaps: 9, extracted: 1, sold: 2, bought: 3, smelted: 0, cast: 0 });
    const again = newGame(1, storage).game;
    expect(again.state.coins).toBe(777);
    expect(again.forge.offers()).toHaveLength(BALANCE.ore.stock);
    expect(again.forge.molten('gold')).toBe(0);
  });

  it('work in progress survives a reload at every step', () => {
    const storage = new MemoryStorage();
    const { game, clock } = newGame(5, storage);
    const gem = finishedGem(game, clock);
    const lots = Object.keys(STAGE_FOR).map(() => buyLump(game, 'gold'));
    game.forge.crush(lots[0]!.id, lumpPixels(lots[0]!)[0]!.x, lumpPixels(lots[0]!)[0]!.y);
    workLot(game, lots[1]!, 'gravel');
    game.forge.grind(lots[1]!.id, 1.5, [{ x: 16, y: 16 }]);
    workLot(game, lots[2]!, 'dust');
    game.forge.sift(lots[2]!.id, { travel: 3, spill: 1 });
    workLot(game, lots[3]!, 'sifted');
    workLot(game, lots[4]!, 'concentrate');
    game.forge.blow(lots[4]!.id, true, 6000);
    game.state.crucible.gold = 900;
    const r = game.forge.cast('gold', 'ring');
    if (!r.ok) throw new Error('cast');
    game.forge.setBar(r.piece!.id, 0, gem.id, 'prong', 3);
    game.forge.cast('gold', 'ingot', 120);
    game.persist();
    const snap = JSON.parse(JSON.stringify(game.state));
    const again = newGame(1, storage).game;
    expect(again.notice).toBeNull();
    expect(again.state).toEqual(snap);
    expect(again.forge.lot(lots[4]!.id)!.smelt.ms).toBeGreaterThan(0);
  });

  it('empties a gem slot whose gem is not there, and keeps the piece', () => {
    const { game, clock } = newGame(5);
    const gem = finishedGem(game, clock);
    game.state.crucible.gold = 900;
    const r = game.forge.cast('gold', 'ring');
    if (!r.ok) throw new Error('cast');
    game.forge.setBar(r.piece!.id, 0, gem.id, 'flush', 3);
    const save = JSON.parse(JSON.stringify(game.state));
    expect(readSave(JSON.stringify(save))).toMatchObject({ ok: true, damaged: false, data: save });
    delete save.stones[gem.id];
    const read = readSave(JSON.stringify(save));
    if (!read.ok) throw new Error(read.reason);
    expect(read.damaged).toBe(true);
    expect(read.data.pieces[r.piece!.id]).toMatchObject({ item: 'ring', slots: [{ stoneId: null, style: null, bars: [] }] });
  });
});

describe('the whole line', () => {
  it('silver ore to a set ring: every loss is on the lot, and the coins add up', () => {
    const { game, clock } = newGame(21);
    const gem = finishedGem(game, clock);
    const lot = buyLump(game, 'silver', 'B', 12_000); // 3.12 cm³ of silver
    game.state.coins = 0;
    const px = lumpPixels(lot);
    game.forge.crush(lot.id, px[0]!.x, px[0]!.y);
    game.forge.crush(lot.id, px[0]!.x, px[0]!.y); // one blow on gravel: −2%
    workLot(game, lot, 'dust');
    game.forge.sift(lot.id, { travel: 1, spill: 2 }); // 2 widths too hard: −7%
    workLot(game, lot, 'concentrate');
    expect(metalLeft(lot)).toBe(Math.round(3120 * 0.98 * 0.93));
    const got = smeltLot(game, lot);
    const r = game.forge.cast('silver', 'ring');
    if (!r.ok) throw new Error('cast');
    for (let i = 0; i < 4; i++) game.forge.setBar(r.piece!.id, 0, gem.id, 'prong', settingZone(r.piece!, 0, 'prong', i).perfectStart);
    const ingot = game.forge.cast('silver', 'ingot');
    if (!ingot.ok) throw new Error('ingot');
    expect(ingot.ingot!.volume).toBe(got - 600);
    const a = game.forge.sellPiece(r.piece!.id);
    const b = game.forge.sellIngot(ingot.ingot!.id);
    if (!a.ok || !b.ok) throw new Error('sale');
    expect(a.coins).toBe(Math.round(0.6 * 70 * 1.6) + 25 + Math.round(sellPrice(gem.species, 100) * 1.24));
    expect(game.state.coins).toBe(a.coins + b.coins);
    expect(game.state.ledger.slice(-2).map((l) => l.coins)).toEqual([a.coins, b.coins]);
  });
});
