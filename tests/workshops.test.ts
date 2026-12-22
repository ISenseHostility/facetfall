import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { ITEM_INFO, pourMs } from '../src/core/metal';
import { SPECIES } from '../src/core/types';
import { ingotName, lotName, pieceName, stoneName } from '../src/ui/views/names';
import { BENCHES, benchCounts, benchToOpen, isPlace, NAV, sceneOf, workshopOf, WORKSHOPS } from '../src/ui/workshops';
import { buyLump, finishedGem, mineStone, newGame, openShell, pixelOfPatch, workLot } from './helpers';

const ID = /[A-Z]{2}-\d{3,}/;

describe('names instead of IDs', () => {
  it('names a stone by what the player knows about it', () => {
    const { game, clock } = newGame();
    const s = mineStone(game, clock, 70);
    expect(s.id).toMatch(ID);
    expect(stoneName(s)).toBe('Unknown geode');
    const p = pixelOfPatch(s, 0);
    game.strike(s.id, p.x, p.y);
    const species = stoneName(game.stone(s.id)!).replace(' geode', '');
    expect(SPECIES.some((x) => stoneName({ ...s, stage: 'opening', species: x }) === `${species} geode`)).toBe(true);
    openShell(game, s);
    expect(stoneName(game.stone(s.id)!)).toBe(`Rough ${species.toLowerCase()}`);
    game.chooseShape(s.id, 'pear');
    game.commitFacet(s.id, game.zoneFor(game.stone(s.id)!).perfectStart);
    while (game.stone(s.id)!.stage !== 'cut') game.commitFacet(s.id, game.zoneFor(game.stone(s.id)!).perfectStart);
    expect(stoneName(game.stone(s.id)!)).toBe(`Pear ${species.toLowerCase()}`);
  });

  it('never gives away a sealed stone, whatever is inside', () => {
    const { game, clock } = newGame();
    const s = mineStone(game, clock, 70);
    for (const species of SPECIES) expect(stoneName({ ...s, species })).toBe('Unknown geode');
  });

  it('names ore, ingots and jewellery by metal', () => {
    const { game } = newGame();
    expect(lotName(buyLump(game, 'cobalt'))).toBe('Cobalt ore');
    expect(ingotName({ metal: 'gold' })).toBe('Gold ingot');
    expect(pieceName({ metal: 'cobalt', item: 'trilogy' })).toBe('Cobalt trilogy ring');
  });
});

describe('workshops', () => {
  it('has a name, a picture and a background for every bench and tab', () => {
    for (const [shop, benches] of Object.entries(WORKSHOPS)) {
      expect(NAV.some((n) => n.id === shop)).toBe(true);
      for (const b of benches) {
        expect(workshopOf(b)).toBe(shop);
        expect(sceneOf(b)).toEqual({ label: BENCHES[b].label, icon: BENCHES[b].icon, bg: BENCHES[b].bg });
      }
    }
    expect(workshopOf('mine')).toBeNull();
    expect(sceneOf('market')).toEqual({ label: 'Market', bg: 'market' });
  });

  it('only takes known places from the address bar', () => {
    for (const id of ['mine', 'lapidary', 'forge', 'cut', 'cast', 'market']) expect(isPlace(id)).toBe(true);
    for (const id of ['', 'constructor', 'toString', 'cuts', '__proto__']) expect(isPlace(id)).toBe(false);
  });

  it('the lapidary opens where a stone is waiting', () => {
    const { game, clock } = newGame();
    expect(benchToOpen(game, 'lapidary', 'polish')).toBe('smash');
    const s = mineStone(game, clock, 70);
    mineStone(game, clock, 70);
    expect(benchCounts(game)).toMatchObject({ smash: 2, cut: 0, polish: 0 });
    openShell(game, s);
    expect(benchCounts(game)).toMatchObject({ smash: 1, cut: 1, polish: 0 });
    expect(benchToOpen(game, 'lapidary', 'smash')).toBe('smash'); // there is work where the player was
    expect(benchToOpen(game, 'lapidary', 'polish')).toBe('cut'); // else the stone that is furthest along
  });

  it('the forge opens at the ore, then at the crucible, then at the setting bench', () => {
    const { game, clock } = newGame();
    expect(benchToOpen(game, 'forge', 'cast')).toBe('crush');
    const lot = buyLump(game, 'gold');
    workLot(game, lot, 'dust');
    expect(benchToOpen(game, 'forge', 'cast')).toBe('sieve');
    game.state.ores = {};
    game.state.crucible.gold = ITEM_INFO.ring.volume;
    expect(benchToOpen(game, 'forge', 'crush')).toBe('cast');
    game.forge.cast('gold', 'ring');
    finishedGem(game, clock);
    expect(benchToOpen(game, 'forge', 'crush')).toBe('set');
  });
});

describe('pouring', () => {
  it('takes longer for more metal, within reason', () => {
    const { baseMs, maxMs } = BALANCE.cast.pour;
    const times = Object.values(ITEM_INFO).map((i) => i.volume).sort((a, b) => a - b).map(pourMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeGreaterThanOrEqual(baseMs);
    expect(times.at(-1)).toBeGreaterThan(times[0]!);
    expect(pourMs(1e9)).toBe(maxMs);
  });
});
