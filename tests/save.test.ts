import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import { bestOf, countLogged } from '../src/core/logbook';
import { backupKey, loadSave, MemoryStorage, readSave, SAVE_KEY, SAVE_VERSION, TAB_KEY, type ReadResult } from '../src/core/save';
import { ITEM_INFO } from '../src/core/metal';
import type { SaveData } from '../src/core/types';
import { buyLump, FakeClock, finishedGem, newGame } from './helpers';

/** A workshop with something of everything in it, as it stands in the browser. */
function richSave() {
  const { game, clock, storage } = newGame(5);
  const gems = [finishedGem(game, clock), finishedGem(game, clock), finishedGem(game, clock)];
  const lot = buyLump(game, 'gold');
  game.state.crucible.gold = 5000;
  const cast = (what: 'necklace' | 'ingot', volume?: number) => {
    const r = game.forge.cast('gold', what, volume);
    if (!r.ok) throw new Error('cast');
    return r;
  };
  const piece = cast('necklace').piece!;
  const ingot = cast('ingot', 500).ingot!;
  for (const slot of [0, 1]) game.forge.setBar(piece.id, slot, gems[slot]!.id, 'flush', 3);
  game.persist();
  // loosely typed, because the tests are about to break it
  const save = JSON.parse(JSON.stringify(game.state));
  return { save, gems: gems.map((g) => g.id), lot: lot.id, piece: piece.id, ingot: ingot.id, storage };
}

function read(save: unknown): Extract<ReadResult, { ok: true }> {
  const r = readSave(JSON.stringify(save));
  if (!r.ok) throw new Error(r.reason);
  return r;
}

/** Storage with room for so many characters, like the 5 MB of a browser. */
class SmallStorage extends MemoryStorage {
  room = Infinity;
  override setItem(key: string, value: string): void {
    let used = key.length + value.length;
    for (const [k, v] of this.map) if (k !== key) used += k.length + v.length;
    if (used > this.room) throw new Error('QuotaExceededError');
    super.setItem(key, value);
  }
}

describe('damaged saves', () => {
  it('a sound save comes back exactly as it was', () => {
    const { save } = richSave();
    expect(read(save)).toEqual({ ok: true, data: save, lost: 0, damaged: false });
  });

  it('drops only the thing that is damaged', () => {
    const { save, gems, lot, ingot, piece } = richSave();
    const breaks: [string, (s: any) => void, (d: SaveData) => unknown][] = [
      ['a gem of an unknown species', (s) => (s.stones[gems[2]!].species = 'kryptonite'), (d) => d.stones[gems[2]!]],
      ['a gem without its cut', (s) => delete s.stones[gems[2]!].cut, (d) => d.stones[gems[2]!]],
      ['a gem that is nothing at all', (s) => (s.stones[gems[2]!] = null), (d) => d.stones[gems[2]!]],
      ['a gem filed under another name', (s) => (s.stones[gems[2]!].id = 'XX-1'), (d) => d.stones[gems[2]!]],
      ['an ore', (s) => (s.ores[lot].size = 'big'), (d) => d.ores[lot]],
      ['an ingot', (s) => (s.ingots[ingot].volume = -4), (d) => d.ingots[ingot]],
    ];
    for (const [what, damage, gone] of breaks) {
      const bad = JSON.parse(JSON.stringify(save));
      damage(bad);
      const r = read(bad);
      expect([what, r.lost, r.damaged, gone(r.data)]).toEqual([what, 1, true, undefined]);
      const things = (d: SaveData) => [d.stones, d.ores, d.ingots, d.pieces].reduce((n, rec) => n + Object.keys(rec).length, 0);
      expect(things(r.data)).toBe(things(save) - 1);
      expect(r.data.coins).toBe(save.coins);
      expect(r.data.pieces[piece]).toEqual(save.pieces[piece]);
    }
  });

  it('takes a gem that is gone out of its piece, and gives back the gems of a piece that is gone', () => {
    const { save, gems, piece } = richSave();
    const noGem = JSON.parse(JSON.stringify(save));
    delete noGem.stones[gems[0]!];
    const a = read(noGem).data;
    expect(a.pieces[piece]!.slots.map((s) => s.stoneId)).toEqual([null, gems[1], null]);
    expect(a.stones[gems[1]!]!.disposition).toBe('set');

    const noPiece = JSON.parse(JSON.stringify(save));
    noPiece.pieces[piece].metal = 'cheese';
    const b = read(noPiece);
    expect(b.lost).toBe(1);
    expect(gems.slice(0, 2).map((id) => b.data.stones[id]!.disposition)).toEqual(['kept', 'kept']);

    // one gem cannot be in two places
    const twice = JSON.parse(JSON.stringify(save));
    twice.pieces[piece].slots[2] = twice.pieces[piece].slots[0];
    expect(read(twice).data.pieces[piece]!.slots.map((s) => s.stoneId)).toEqual([gems[0], gems[1], null]);

    const noSlots = JSON.parse(JSON.stringify(save));
    delete noSlots.pieces[piece].slots;
    expect(read(noSlots).data.pieces[piece]!.slots).toHaveLength(ITEM_INFO.necklace.slots);
  });

  it('puts back what a workshop cannot do without', () => {
    const { save } = richSave();
    save.ledger = [{ kind: 'sell', stoneId: 'x', coins: 5, balance: 321, at: 1 }, 'junk'];
    for (const k of ['coins', 'serial', 'rng', 'crucible', 'active', 'stats', 'settings', 'logbook']) delete save[k];
    const { data } = read(save);
    expect(data.coins).toBe(321); // the last balance that was written down
    expect(data.ledger).toHaveLength(1);
    const serials = [data.stones, data.ores, data.ingots, data.pieces].flatMap((rec) => Object.values(rec).map((v) => v.serial));
    expect(data.serial).toBe(Math.max(...serials)); // no name is ever given out twice
    expect(data.crucible.gold).toBe(0);
    expect(data.settings.sound).toBe(true);
    // and it can be played on
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    const { game, clock } = newGame(1, storage);
    expect(finishedGem(game, clock).stage).toBe('finished');
  });

  it('tells what is no save from a save it is too old for', () => {
    expect(readSave('')).toEqual({ ok: false, reason: 'unreadable' });
    expect(readSave('[1, 2]')).toEqual({ ok: false, reason: 'unreadable' });
    expect(readSave('{"name":"holiday"}')).toEqual({ ok: false, reason: 'unreadable' });
    expect(readSave(JSON.stringify({ ...richSave().save, version: SAVE_VERSION + 1 }))).toEqual({ ok: false, reason: 'newer' });
  });

  it('says what happened, and keeps the damaged save for whoever wants to look at it', () => {
    const { save, gems, storage } = richSave();
    save.stones[gems[2]!].species = 'kryptonite';
    const text = JSON.stringify(save);
    storage.setItem(SAVE_KEY, text);
    const r = loadSave(storage, 1);
    expect(r.fresh).toBe(false);
    expect(r.notice).toMatch(/One thing in it could not be kept.*backup/);
    expect(storage.getItem(backupKey(1))).toBe(text);
  });

  it('never writes over the first backups', () => {
    const storage = new MemoryStorage();
    const load = (text: string) => {
      storage.setItem(SAVE_KEY, text);
      loadSave(storage, 1);
    };
    for (let i = 1; i <= 7; i++) load(`broken ${i}`);
    load('broken 2'); // seen before: no second copy
    expect([1, 2, 3, 4, 5, 6].map((n) => storage.getItem(backupKey(n)))).toEqual(['broken 1', 'broken 2', 'broken 3', 'broken 4', 'broken 7', null]);
  });

  it('without room for a backup, the save itself is worth more', () => {
    const { save, gems } = richSave();
    save.stones[gems[2]!].species = 'kryptonite';
    const storage = new SmallStorage();
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    storage.room = JSON.stringify(save).length + 200;
    const r = loadSave(storage, 1);
    expect(r.notice).not.toMatch(/backup/);
    expect(r.data.stones[gems[0]!]).toBeDefined();
    expect(storage.getItem(SAVE_KEY)).not.toBeNull();
    // one that cannot be read at all makes way for the new workshop
    const junk = 'x'.repeat(storage.room - 100);
    storage.setItem(SAVE_KEY, junk);
    expect(loadSave(storage, 1).notice).toMatch(/backup/);
    expect(storage.getItem(backupKey(1))).toBe(junk);
  });
});

describe('saving', () => {
  it('says so while nothing can be saved, tries again, and says when it works', () => {
    const storage = new SmallStorage();
    const { game, clock } = newGame(5, storage);
    game.persist();
    const seen: string[] = [];
    game.subscribe(() => seen.push(game.saveState));
    storage.room = 50;
    const gem = finishedGem(game, clock);
    expect(game.saveState).toBe('failed');
    expect(seen).toContain('failed');
    game.flush();
    expect(game.saveState).toBe('failed');
    storage.room = Infinity;
    game.flush(); // comes round every second
    expect(game.saveState).toBe('ok');
    expect(newGame(1, storage).game.stone(gem.id)).toBeDefined();
  });

  it('a full storage still gives back the save that is in it', () => {
    const storage = new SmallStorage();
    const { game, clock } = newGame(5, storage);
    const gem = finishedGem(game, clock);
    game.persist();
    storage.room = 0;
    const again = new Game({ storage, clock: new FakeClock(), seed: 1, tab: 'aaa' });
    expect(again.stone(gem.id)).toBeDefined();
  });

  it('can be played without any storage, and knows that nothing is kept', () => {
    const clock = new FakeClock();
    const game = new Game({ storage: null, clock, seed: 5 });
    expect(game.saveState).toBe('blocked');
    finishedGem(game, clock);
    expect(game.saveState).toBe('blocked');
  });
});

describe('two tabs', () => {
  const open = (storage: MemoryStorage, tab: string) => new Game({ storage, clock: new FakeClock(), seed: 5, tab });

  it('only the tab that was opened last saves', () => {
    const storage = new MemoryStorage();
    const a = open(storage, 'a');
    a.persist();
    const b = open(storage, 'b');
    const gem = b.stock()[0]!;
    b.state.coins = 99_999;
    expect(b.buy(gem.id).ok).toBe(true);
    // the first tab still has its old picture of things; it must not save it
    a.setSound(false);
    a.flush();
    expect(a.saveState).toBe('moved');
    expect(b.saveState).toBe('ok');
    const saved = JSON.parse(storage.getItem(SAVE_KEY)!) as SaveData;
    expect(saved.stones[gem.id]!.owner).toBe('player');
    expect(storage.getItem(TAB_KEY)).toBe('b');
    // going back to the first tab opens it anew, and now the other one stands still
    const again = open(storage, 'a2');
    expect(again.stone(gem.id)!.owner).toBe('player');
    expect(b.checkTab()).toBe(true);
    expect(b.saveState).toBe('moved');
  });

  it('a tab that lost the workshop stays out, also when the other one is reset', () => {
    const storage = new MemoryStorage();
    const a = open(storage, 'a');
    open(storage, 'b');
    expect(a.checkTab()).toBe(true);
    storage.removeItem(TAB_KEY);
    expect(a.checkTab()).toBe(true);
    const before = storage.getItem(SAVE_KEY);
    a.resetSave(3);
    expect(storage.getItem(SAVE_KEY)).toBe(before);
  });
});

describe('reset and import', () => {
  it('keep the sound setting of this device', () => {
    const { save } = richSave();
    const { game } = newGame(9);
    game.setSound(false);
    game.resetSave(4);
    expect(game.state.settings.sound).toBe(false);
    expect(game.state.coins).toBe(500);
    game.replaceSave(read(save).data);
    expect(game.state.settings.sound).toBe(false);
    expect(game.state.coins).toBe(save.coins);
  });

  it('an exported save comes back whole on another device', () => {
    const { save, gems, piece } = richSave();
    const { game, storage } = newGame(9);
    game.replaceSave(read(save).data);
    expect(game.state.stones[gems[2]!]).toEqual(save.stones[gems[2]!]);
    expect(game.state.pieces[piece]).toEqual(save.pieces[piece]);
    expect(game.state.logbook).toEqual(save.logbook);
    expect(newGame(1, storage).game.state).toEqual(game.state);
  });
});

describe('logbook', () => {
  it('writes down each cut the player finishes, with the best score', () => {
    const { game, clock } = newGame(5);
    const gem = finishedGem(game, clock);
    const book = game.state.logbook;
    expect(countLogged(book)).toBe(1);
    expect(bestOf(book, gem.species, gem.cut.shape!)).toBe(game.score(gem));
    // selling the gem does not take it out of the book, and buying one does not put it in
    game.sell(gem.id);
    expect(countLogged(book)).toBe(1);
    game.state.coins = 99_999;
    for (const s of game.stock()) game.buy(s.id);
    expect(countLogged(book)).toBe(1);
  });

  it('tells a new cut from a better one', () => {
    const { game, clock } = newGame(5);
    const gem = finishedGem(game, clock);
    const { species } = gem;
    const shape = gem.cut.shape!;
    const again = () => {
      gem.stage = 'polishing';
      gem.polish.passes = 2;
      gem.polish.pad = 2;
      gem.polish.progress = 0;
      for (;;) {
        const r = game.rub(gem.id, 5);
        if (r.passDone || !r.progressed) return r;
      }
    };
    expect(again()).toMatchObject({ finished: true, logged: null }); // the same score once more
    game.state.logbook[species]![shape] = 12;
    expect(again()).toMatchObject({ finished: true, logged: 'better' });
    expect(bestOf(game.state.logbook, species, shape)).toBe(game.score(gem));
    game.state.logbook = {};
    expect(again()).toMatchObject({ finished: true, logged: 'new' });
  });

  it('starts older saves off with the gems the player still has', () => {
    const { save, gems } = richSave();
    const old = { ...save, version: 2 };
    delete old.logbook;
    const { data, damaged } = read(old);
    expect(damaged).toBe(false);
    expect(data.version).toBe(SAVE_VERSION);
    expect(data.logbook).toEqual(save.logbook);
    for (const id of gems) expect(bestOf(data.logbook, data.stones[id]!.species, data.stones[id]!.cut.shape!)).not.toBeNull();
  });
});
