import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { facetZone } from '../src/core/cut';
import { heatZone } from '../src/core/furnace';
import type { Game } from '../src/core/game';
import { RANKS, TOP_RANK } from '../src/core/guild';
import { ITEM_INFO } from '../src/core/metal';
import { bonusFor, CLIENTS, gemsFit, isEasy, isFamily, MASTERPIECES, minOf, newOrder, starsFor } from '../src/core/orders';
import { mulberryStep } from '../src/core/rng';
import { readSave, SAVE_VERSION } from '../src/core/save';
import { buildShell } from '../src/core/shell';
import { bestShaft, chanceIn, FAMILY_OF, LODE_OF, ODDS, SPECIES_IN } from '../src/core/shafts';
import { settingZone } from '../src/core/setting';
import { MAX_LEVEL, nextLevel, toolAt } from '../src/core/tools';
import { FAMILIES, SHAFTS, SHAPES, SPECIES, TOOLS, type GemWant, type Item, type Metal, type Order, type Piece, type Shaft, type Shape, type Species, type Stone, type Want } from '../src/core/types';
import { CLIENT_LIST, SHAFT_INFO, TOOL_INFO, wantGrade, wantHelp, wantTitle } from '../src/ui/wants';
import { finishedGem, gemPixelUnder, mineStone, newGame } from './helpers';

const dice = (seed: number) => () => {
  const [v, next] = mulberryStep(seed);
  seed = next;
  return v;
};

let serial = 5000;
/** A finished gem of the player's own, made to measure. */
function gem(game: Game, species: Species, score: number, shape: Shape = 'round', over: Partial<Stone> = {}): Stone {
  const id = `FF-${++serial}`;
  const model = Object.values(game.state.stones)[0]!; // whatever the merchant has out
  const s: Stone = { ...structuredClone(model), id, serial, species, origin: 'mined', owner: 'player', stage: 'finished', maxScore: score, damage: [], disposition: 'kept', listedAt: null, boughtFor: null, ...over };
  s.cut.shape = shape;
  game.state.stones[id] = s;
  return s;
}

function piece(game: Game, metal: Metal, item: Item, gems: Stone[]): Piece {
  const id = `JW-${++serial}`;
  for (const g of gems) g.disposition = 'set';
  const slots = Array.from({ length: ITEM_INFO[item].slots }, (_, i) => (gems[i] ? { stoneId: gems[i]!.id, style: 'flush' as const, bars: ['perfect' as const] } : { stoneId: null, style: null, bars: [] }));
  return (game.state.pieces[id] = { id, serial, seed: 1, metal, item, volume: ITEM_INFO[item].volume, createdAt: 1, slots });
}

/** Put exactly this on the board. */
function ask(game: Game, want: Want, over: Partial<Order> = {}): Order {
  const o: Order = { id: `OD-${900 + game.state.guild.orders.length}`, client: 0, want, stars: 1, bonus: 50, ...over };
  game.state.guild.orders.push(o);
  return o;
}
const loose = (of: GemWant['of'], min = 40, shape: Shape | null = null): Want => ({ item: null, metal: null, gems: [{ of, shape, min }] });

/** The best thing anybody could make for a wish. */
function make(game: Game, w: Want): Stone | Piece {
  const kind = (of: GemWant['of']): Species => (of === null ? 'agate' : isFamily(of) ? SPECIES_IN[of][0]! : of);
  const gems = w.gems.map((g) => gem(game, kind(g.of), 100, g.shape ?? 'round'));
  return w.item ? piece(game, w.metal ?? 'copper', w.item, gems) : gems[0]!;
}

describe('orders', () => {
  it('start with something for a beginner: any gem, a cut, and a piece without gems', () => {
    for (let seed = 1; seed < 40; seed++) {
      const { game } = newGame(seed);
      const [a, b, c] = game.guild.orders();
      expect(game.guild.orders()).toHaveLength(3);
      expect(a!.want).toEqual(loose(null));
      expect(b!.want.gems[0]).toMatchObject({ of: null, min: 40 });
      expect(b!.want.gems[0]!.shape).not.toBeNull();
      expect(c!.want.item).not.toBeNull();
      expect(c!.want.gems).toEqual([]);
    }
  });

  it('can always be done: with a metal and a species that can be had, and gems that fit the piece', () => {
    const shafts = (rank: number): Shaft[] => SHAFTS.filter((s) => s === 'hill' || BALANCE.shafts[s].rank <= rank);
    for (let rank = 0; rank <= TOP_RANK; rank++)
      for (const open of [['hill'] as Shaft[], shafts(rank)]) {
        const random = dice(rank * 77 + open.length);
        const board: Order[] = [];
        for (let made = 0; made < 500; made++) {
          const o = { id: `OD-${made}`, ...newOrder({ rank, open, board, made, random }) };
          const { want } = o;
          expect(o.stars).toBeGreaterThanOrEqual(1);
          expect(o.stars).toBeLessThanOrEqual(3);
          expect(o.bonus).toBeGreaterThan(0);
          expect(Number.isInteger(o.bonus)).toBe(true);
          expect(board.some((x) => x.client === o.client)).toBe(false);
          expect(o.client).toBeLessThan(CLIENTS);
          expect(want.gems.length).toBe(want.item ? (want.gems.length ? ITEM_INFO[want.item].slots : 0) : 1);
          if (want.metal) expect(BALANCE.guild.metals[rank]![want.metal]).toBeGreaterThan(0);
          for (const g of want.gems) {
            expect(g.min).toBeLessThanOrEqual(minOf('S'));
            if (g.of && !isFamily(g.of)) expect(chanceIn(bestShaft(g.of, open), g.of)).toBeGreaterThanOrEqual(BALANCE.guild.minChance);
          }
          board.push(o);
          expect(board.some((x) => isEasy(x.want))).toBe(true);
          if (board.length === 4) board.splice(Math.floor(random() * 4), 1);
        }
      }
  });

  it('are met by a thing made for them, and by nothing one step short', () => {
    const { game } = newGame(3);
    const random = dice(9);
    for (let rank = 0; rank <= TOP_RANK; rank++)
      for (let i = 0; i < 120; i++) {
        const { want } = newOrder({ rank, open: SHAFTS, board: [], made: 10, random });
        const thing = make(game, want);
        expect(game.guild.candidates(want).map((c) => c.id), wantTitle(want)).toContain(thing.id);
        if (want.gems.length) {
          const first = 'species' in thing ? thing : game.stone(thing.slots[0]!.stoneId)!;
          first.maxScore = want.gems[0]!.min - 1;
          expect(game.guild.candidates(want).map((c) => c.id)).not.toContain(thing.id);
        }
        game.state.pieces = {};
        for (const s of Object.values(game.state.stones)) if (s.owner === 'player') delete game.state.stones[s.id];
      }
  });

  it('match every wish with a gem of its own', () => {
    const { game } = newGame();
    const ruby = gem(game, 'ruby', 90);
    const garnet = gem(game, 'garnet', 90);
    const warm: GemWant = { of: 'warm', shape: null, min: 70 };
    const rubyWish: GemWant = { of: 'ruby', shape: null, min: 70 };
    expect(gemsFit([ruby, garnet], [warm, rubyWish])).toBe(true); // the ruby must not be used up by "warm"
    expect(gemsFit([ruby], [warm, rubyWish])).toBe(false);
    expect(gemsFit([garnet, garnet], [warm, rubyWish])).toBe(false);
  });

  it('take loose gems only when they are the player’s own work, and pieces only when they are finished', () => {
    const { game } = newGame();
    game.state.guild.orders = [];
    const want = loose('ruby');
    gem(game, 'ruby', 90, 'round', { origin: 'merchant', boughtFor: 900 });
    gem(game, 'ruby', 90, 'round', { owner: 'merchant', disposition: null });
    gem(game, 'ruby', 90, 'round', { stage: 'polishing', disposition: null });
    expect(game.guild.candidates(want)).toEqual([]);
    const ring: Want = { item: 'ring', metal: 'silver', gems: [{ of: 'warm', shape: null, min: 70 }] };
    const bought = piece(game, 'silver', 'ring', [gem(game, 'ruby', 90, 'round', { origin: 'merchant', boughtFor: 900 })]);
    expect(game.guild.candidates(ring).map((c) => c.id)).toEqual([bought.id]);
    bought.slots[0] = { ...bought.slots[0]!, style: 'prong', bars: ['perfect'] }; // three prongs to go
    expect(game.guild.candidates(ring)).toEqual([]);
  });
});

describe('delivering', () => {
  it('pays the market price and the bonus, once, and brings stars and a new client', () => {
    const { game } = newGame();
    game.state.guild.orders = [];
    const o = ask(game, loose('blue', 55), { stars: 2, bonus: 120 });
    const s = gem(game, 'sapphire', 80);
    const worth = game.quote(s).sell;
    const { coins } = game.state;
    expect(game.guild.waiting()).toBe(1);
    expect(game.guild.deliver(o.id, s.id)).toMatchObject({ ok: true, coins: worth + 120, stars: 2 });
    expect(game.state.coins).toBe(coins + worth + 120);
    expect(game.stone(s.id)).toBeNull();
    expect(game.state.guild).toMatchObject({ stars: 2, filled: 1 });
    expect(game.guild.order(o.id)).toBeNull();
    expect(game.guild.orders()).toHaveLength(BALANCE.guild.orders);
    expect(game.guild.deliver(o.id, s.id).ok).toBe(false);
    expect(game.state.coins).toBe(coins + worth + 120);
    expect(game.state.ledger.at(-1)).toMatchObject({ kind: 'sell', stoneId: s.id, coins: worth + 120 });
  });

  it('takes a piece with its gems', () => {
    const { game } = newGame();
    const o = ask(game, { item: 'ring', metal: 'gold', gems: [{ of: 'ruby', shape: null, min: 70 }] });
    const ruby = gem(game, 'ruby', 90);
    const ring = piece(game, 'gold', 'ring', [ruby]);
    const worth = game.forge.piecePrice(ring);
    expect(game.guild.deliver(o.id, ring.id)).toMatchObject({ ok: true, coins: worth + o.bonus });
    expect(game.forge.piece(ring.id)).toBeNull();
    expect(game.stone(ruby.id)).toBeNull();
  });

  it('refuses what was not asked for and changes nothing', () => {
    const { game } = newGame();
    const o = ask(game, loose('ruby', 85));
    const s = gem(game, 'ruby', 84);
    const before = JSON.stringify(game.state);
    expect(game.guild.deliver(o.id, s.id)).toMatchObject({ ok: false, reason: 'unfit' });
    expect(game.guild.deliver('OD-0', s.id)).toMatchObject({ ok: false, reason: 'missing' });
    expect(JSON.stringify(game.state)).toBe(before);
  });

  it('a client who is sent away is replaced after the next stone, not at once', () => {
    const { game, clock } = newGame();
    const [a] = game.guild.orders();
    expect(game.guild.pass(a!.id)).toBe(true);
    expect(game.guild.pass(a!.id)).toBe(false);
    expect(game.guild.orders()).toHaveLength(2);
    mineStone(game, clock, 20);
    expect(game.guild.orders()).toHaveLength(3);
  });

  it('knows which cuts are wanted in a rough gem, while it can still be good enough', () => {
    const { game } = newGame();
    game.state.guild.orders = [];
    ask(game, loose('warm', 70, 'pear'));
    ask(game, loose('ruby', 85, 'heart'));
    ask(game, loose('blue', 40, 'oval'));
    ask(game, loose(null, 40, 'rose'));
    const rough = (score: number) => gem(game, 'ruby', score, 'round', { stage: 'rough', disposition: null, cut: { shape: null, facets: [] } });
    expect([...game.guild.cutsFor(rough(90))]).toEqual(['pear', 'heart', 'rose']);
    expect([...game.guild.cutsFor(rough(72))]).toEqual(['pear', 'rose']);
  });

  it('works with a gem that went through every bench', () => {
    const { game, clock } = newGame();
    const s = finishedGem(game, clock);
    const order = game.guild.orders()[0]!;
    expect(game.guild.ordersFor(s).map((o) => o.id)).toContain(order.id);
    expect(game.guild.deliver(order.id, s.id).ok).toBe(true);
  });
});

describe('ranks', () => {
  it('can be climbed to the top, one masterpiece at a time', () => {
    const { game } = newGame();
    for (let rank = 0; rank < TOP_RANK; rank++) {
      const want = MASTERPIECES[rank]!;
      const thing = make(game, want);
      game.state.guild.stars = BALANCE.guild.ranks[rank]!.stars - 1;
      expect(game.guild.called).toBe(false);
      expect(game.guild.present(thing.id)).toMatchObject({ ok: false, reason: 'stars' });
      game.state.guild.stars += 1;
      expect(game.guild.called).toBe(true);
      const worth = 'species' in thing ? game.quote(thing).sell : game.forge.piecePrice(thing);
      const { coins } = game.state;
      expect(game.guild.present(thing.id)).toEqual({ ok: true, rank: rank + 1, coins: worth + BALANCE.guild.ranks[rank]!.prize });
      expect(game.state.coins).toBe(coins + worth + BALANCE.guild.ranks[rank]!.prize);
      expect(game.stone(thing.id) ?? game.forge.piece(thing.id)).toBeNull();
      expect(game.guild.progress()?.have ?? 0).toBe(0);
    }
    expect(game.guild.rank).toBe(TOP_RANK);
    expect(game.guild.masterpiece()).toBeNull();
    expect(game.guild.progress()).toBeNull();
    expect(game.guild.present('FF-1')).toMatchObject({ ok: false, reason: 'top' });
    // the hall keeps them all, and so does the save
    expect(game.state.guild.trophies.map((t) => [t.rank, t.piece?.item ?? null, t.stones.length])).toEqual([[0, null, 1], [1, 'ring', 1], [2, 'necklace', 3], [3, 'armband', 3], [4, 'crown', 3]]);
    const back = readSave(JSON.stringify(game.state));
    expect(back).toMatchObject({ ok: true, lost: 0, damaged: false });
    if (back.ok) expect(back.data.guild).toEqual(game.state.guild);
  });

  it('has as many names, goals and masterpieces as it needs', () => {
    expect(RANKS).toHaveLength(TOP_RANK + 1);
    expect(MASTERPIECES).toHaveLength(TOP_RANK);
    expect(BALANCE.guild.ranks).toHaveLength(TOP_RANK);
    for (const list of [BALANCE.guild.kinds, BALANCE.guild.grades, BALANCE.guild.metals]) expect(list).toHaveLength(TOP_RANK + 1);
    const stars = BALANCE.guild.ranks.map((r) => r.stars);
    expect(stars).toEqual([...stars].sort((a, b) => a - b));
  });

  it('pays more for more', () => {
    const easy = loose(null);
    const hard: Want = { item: 'necklace', metal: 'gold', gems: Array.from({ length: 3 }, () => ({ of: 'blue' as const, shape: null, min: 85 })) };
    expect(starsFor(easy)).toBe(1);
    expect(starsFor(hard)).toBe(3);
    expect(bonusFor(hard, 2, ['hill'])).toBeGreaterThan(bonusFor(easy, 2, ['hill']));
    expect(bonusFor(easy, 3, ['hill'])).toBeGreaterThan(bonusFor(easy, 0, ['hill']));
  });
});

describe('shafts', () => {
  it('sort every species into one colour', () => {
    expect(FAMILIES.flatMap((f) => SPECIES_IN[f]).sort()).toEqual([...SPECIES].sort());
    for (const s of SPECIES) expect(SPECIES_IN[FAMILY_OF[s]]).toContain(s);
  });

  it('are rich in their own colour, still give the rest, and leave the hillside as it was', () => {
    expect(ODDS.hill).toEqual(BALANCE.rarity);
    for (const shaft of SHAFTS) {
      const lode = LODE_OF[shaft];
      for (const s of SPECIES) expect(ODDS[shaft][s]).toBeGreaterThan(0);
      if (!lode) continue;
      expect(chanceIn(shaft, lode)).toBeCloseTo(0.75, 2);
      expect(bestShaft(lode, SHAFTS)).toBe(shaft);
      // the commonest one is no rarer there, and all the others are easier to find
      for (const s of SPECIES_IN[lode]) expect(chanceIn(shaft, s)).toBeGreaterThan(chanceIn('hill', s) - 1e-9);
    }
  });

  it('open for coins, from their rank on, and give what they promise', () => {
    const { game, clock } = newGame(11);
    game.state.coins = 700;
    expect(game.guild.buyShaft('ember')).toMatchObject({ ok: false, reason: 'rank' });
    expect(game.digIn('ember')).toBe(false);
    game.state.guild.rank = 1;
    expect(game.guild.buyShaft('gallery')).toMatchObject({ ok: false, reason: 'rank' });
    expect(game.guild.buyShaft('ember').ok).toBe(true);
    expect(game.state).toMatchObject({ coins: 100, shaft: 'ember', shafts: ['hill', 'ember'] });
    expect(game.guild.buyShaft('ember')).toMatchObject({ ok: false, reason: 'open' });
    const found = Array.from({ length: 200 }, () => FAMILY_OF[mineStone(game, clock, 2).species]);
    expect(found.filter((f) => f === 'warm').length).toBeGreaterThan(120);
    expect(game.digIn('hill')).toBe(true);
    expect(game.state.shaft).toBe('hill');
  });
});

describe('tools', () => {
  it('cost coins, level by level, from a rank on', () => {
    for (const t of TOOLS) {
      const { game } = newGame();
      game.state.coins = 1_000_000;
      let spent = 0;
      for (let level = 1; level <= MAX_LEVEL; level++) {
        const next = nextLevel(game.state, t)!;
        expect(next.level).toBe(level);
        if (next.rank > 0) {
          game.state.guild.rank = next.rank - 1;
          expect(game.guild.buyTool(t)).toMatchObject({ ok: false, reason: 'rank' });
        }
        game.state.guild.rank = next.rank;
        expect(game.guild.buyTool(t).ok).toBe(true);
        spent += next.price;
        expect(game.state).toMatchObject({ coins: 1_000_000 - spent, tools: { [t]: level } });
        expect(toolAt(t, level)).not.toBe(toolAt(t, level - 1));
      }
      expect(nextLevel(game.state, t)).toBeNull();
      expect(game.guild.buyTool(t)).toMatchObject({ ok: false, reason: 'max' });
    }
    const { game } = newGame();
    game.state.coins = 10;
    expect(game.guild.buyTool('pick')).toMatchObject({ ok: false, reason: 'funds' });
    expect(game.state.coins).toBe(10);
  });

  it('do what they say', () => {
    const { game, clock } = newGame(4);
    const at = (t: (typeof TOOLS)[number], level: number) => (game.state.tools[t] = level);
    // pickaxe: fewer taps for a full meter
    at('pick', 3);
    expect(game.fullMeterTaps).toBe(50);
    expect(mineStone(game, clock, 50).maxScore).toBe(100);
    at('pick', 0);
    expect(mineStone(game, clock, 50).maxScore).toBeLessThan(100);
    // chisel: hitting the gem costs less
    const slip = (level: number): number => {
      at('chisel', level);
      const s = mineStone(game, clock, 60);
      const patch = Array.from({ length: buildShell(s.seed, s.shell.variant).count }, (_, i) => i).find((i) => gemPixelUnder(s, i))!;
      const { x, y } = gemPixelUnder(s, patch)!;
      for (let n = 0; n < 2; n++) game.strike(s.id, x, y); // first the rock, then the gem under it
      return s.maxScore - game.score(game.stone(s.id)!);
    };
    const slips = [0, 1, 2, 3].map(slip);
    for (let i = 1; i < 4; i++) expect(slips[i]).toBeLessThan(slips[i - 1]!);
    expect(slips[3]).toBeGreaterThan(0);
    // cutting wheel, furnace lining, loupe: more green
    expect(facetZone(9, 0, 2).end - facetZone(9, 0, 2).start).toBe(facetZone(9, 0).end - facetZone(9, 0).start + 2);
    for (const metal of ['copper', 'platinum'] as const) expect(heatZone(metal, 3).end - heatZone(metal, 3).start).toBe(heatZone(metal).end - heatZone(metal).start + 3);
    for (const style of ['prong', 'flush'] as const) {
      const plain = settingZone({ seed: 5 }, 0, style, 0);
      const better = settingZone({ seed: 5 }, 0, style, 0, 3);
      expect(better.end - better.start).toBe(plain.end - plain.start + 3);
    }
    // board: more orders, at once
    game.state.coins = 1000;
    game.guild.buyTool('board');
    expect(game.guild.orders()).toHaveLength(4);
  });

  it('blasting powder sometimes brings up a second stone, as good as the first', () => {
    const { game, clock } = newGame(4);
    game.state.tools.powder = 3;
    let seconds = 0;
    for (let i = 0; i < 200; i++) {
      const before = game.queue('smash').length;
      game.mineTap(clock.now());
      clock.advance(5000);
      game.mineTap(clock.now());
      clock.advance(5000);
      const r = game.extract(clock.now());
      if (!r.ok) throw new Error(r.reason);
      expect(game.queue('smash').length).toBe(before + (r.second ? 2 : 1));
      if (!r.second) continue;
      seconds++;
      expect(r.second.id).not.toBe(r.stone.id);
      expect(r.second.maxScore).toBe(r.stone.maxScore);
    }
    expect(seconds).toBeGreaterThan(45);
    expect(seconds).toBeLessThan(95);
  });
});

describe('saves', () => {
  it('a workshop from before the guild opens as an apprentice, with everything it had', () => {
    const { game, clock } = newGame();
    const s = finishedGem(game, clock);
    game.state.coins = 4321;
    const { guild, tools, shafts, shaft, ...old } = JSON.parse(JSON.stringify(game.state));
    void [guild, tools, shafts, shaft];
    const r = readSave(JSON.stringify({ ...old, version: 3 }));
    if (!r.ok) throw new Error(r.reason);
    expect(r).toMatchObject({ lost: 0, damaged: false });
    expect(r.data).toMatchObject({ version: SAVE_VERSION, coins: 4321, shafts: ['hill'], shaft: 'hill', guild: { rank: 0, stars: 0, orders: [] } });
    expect(r.data.stones[s.id]).toEqual(game.stone(s.id));
    expect(Object.values(r.data.tools).every((l) => l === 0)).toBe(true);
  });

  it('put a damaged guild right and keep the rest', () => {
    const { game } = newGame();
    game.state.guild.rank = 2;
    game.state.guild.stars = 20;
    const broken = (f: (s: any) => void) => {
      const s = JSON.parse(JSON.stringify(game.state));
      f(s);
      const r = readSave(JSON.stringify(s));
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    };
    expect(broken((s) => (s.guild.rank = 99)).guild).toMatchObject({ rank: 0, stars: 20 });
    expect(broken((s) => (s.guild.orders[1].want.gems = 'three')).guild.orders).toHaveLength(2);
    expect(broken((s) => (s.guild.orders[0].client = 400)).guild.orders).toHaveLength(2);
    expect(broken((s) => (s.guild.made = 'many')).guild.made).toBe(3);
    expect(broken((s) => (s.tools.pick = 7)).tools.pick).toBe(0);
    expect(broken((s) => (s.shafts = ['star', 'cellar']))).toMatchObject({ shafts: ['hill', 'star'], shaft: 'hill' });
    expect(broken((s) => (s.shaft = 'star')).shaft).toBe('hill');
    expect(broken((s) => delete s.guild).guild).toMatchObject({ rank: 0, orders: [] });
    expect(broken((s) => (s.guild.trophies = [{ rank: 1, piece: { id: 1 }, stones: [] }])).guild.trophies).toEqual([]);
  });
});

describe('words', () => {
  it('has a name and a line for every client, shaft and tool', () => {
    expect(CLIENT_LIST).toHaveLength(CLIENTS);
    expect(new Set(CLIENT_LIST.map((c) => c.name)).size).toBe(CLIENTS);
    for (const s of SHAFTS) expect(SHAFT_INFO[s].name).toBeTruthy();
    for (const t of TOOLS) expect(new Set([0, 1, 2, 3].map((l) => TOOL_INFO[t].does(toolAt(t, l)))).size).toBe(4);
  });

  it('says what is asked for', () => {
    expect(wantTitle(loose(null))).toBe('Any gem');
    expect(wantTitle(loose(null, 40, 'pear'))).toBe('Any gem, pear cut');
    expect(wantTitle(loose('green', 40, 'step'))).toBe('Green or violet gem, emerald cut');
    expect(wantTitle(loose('emerald', 40, 'oldmine'))).toBe('Emerald, old mine cut');
    const set = (item: Item, metal: Metal, ofs: GemWant['of'][]): Want => ({ item, metal, gems: ofs.map((of) => ({ of, shape: null, min: 70 })) });
    expect(wantTitle(set('charm', 'copper', []))).toBe('Copper charm');
    expect(wantTitle(set('ring', 'silver', ['blue']))).toBe('Silver ring with a blue gem');
    expect(wantTitle(set('ring', 'silver', ['opal']))).toBe('Silver ring with an opal');
    expect(wantTitle(set('earrings', 'gold', ['ruby', 'ruby']))).toBe('Gold earrings with 2 rubies');
    expect(wantTitle(set('necklace', 'gold', ['topaz', 'topaz', 'topaz']))).toBe('Gold necklace with 3 topazes');
    expect(wantTitle(MASTERPIECES[4]!)).toBe('Gold crown with a ruby, a sapphire and a diamond');
    expect(wantHelp(loose('warm'))).toBe('Agate, citrine, garnet, topaz or ruby');
    expect(wantHelp(loose('ruby'))).toBeNull();
    expect(wantGrade(loose('ruby', 70))).toBe('B');
    for (const shape of SHAPES) expect(wantTitle(loose('ruby', 40, shape))).toMatch(/^Ruby, [a-z ]+ cut$/);
  });
});
