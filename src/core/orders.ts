/** What people ask for: which gems and pieces will do, and how new orders are made up. */
import { BALANCE, GRADE_BANDS } from './balance';
import { scoreFactor } from './market';
import { castingPrice, ITEM_INFO } from './metal';
import { pick, pickWeighted, type Rng } from './rng';
import { scoreOf } from './score';
import { slotDone, slotOpen } from './setting';
import { averageBase, bestShaft, chanceIn, FAMILY_OF } from './shafts';
import { FAMILIES, METALS, SHAPES, SPECIES, type Family, type GemWant, type Item, type Order, type Piece, type Shaft, type Species, type Stone, type Want } from './types';

/** How many clients there are. Their names and what they say are in the UI. */
export const CLIENTS = 16;

export const isFamily = (of: GemWant['of']): of is Family => (FAMILIES as readonly (string | null)[]).includes(of);

// ---------------------------------------------------------------- what will do

export function gemFits(stone: Stone, want: GemWant): boolean {
  if (want.of !== null && want.of !== stone.species && want.of !== FAMILY_OF[stone.species]) return false;
  if (want.shape !== null && want.shape !== stone.cut.shape) return false;
  return scoreOf(stone) >= want.min;
}

/** Is there a different gem for every wish? */
export function gemsFit(stones: readonly Stone[], wants: readonly GemWant[]): boolean {
  const [first, ...rest] = wants;
  if (!first) return true;
  return stones.some((s, i) => gemFits(s, first) && gemsFit([...stones.slice(0, i), ...stones.slice(i + 1)], rest));
}

/** A loose gem has to be the player's own work: mined, cut and polished here. */
export function gemWillDo(stone: Stone, want: Want): boolean {
  return want.item === null && stone.origin === 'mined' && gemFits(stone, want.gems[0]!);
}

/** A piece always is. The gems in it may come from the merchant, and it may hold more than was asked. */
export function pieceWillDo(piece: Piece, want: Want, gemOf: (id: string) => Stone | null): boolean {
  if (piece.item !== want.item || (want.metal !== null && piece.metal !== want.metal) || piece.slots.some(slotOpen)) return false;
  const stones = piece.slots.filter(slotDone).flatMap((s) => gemOf(s.stoneId!) ?? []);
  return gemsFit(stones, want.gems);
}

/** What each rank has to make to be let into the next one. The guild keeps it. */
export const MASTERPIECES: readonly Want[] = [
  { item: null, metal: null, gems: [{ of: null, shape: null, min: 70 }] },
  { item: 'ring', metal: 'silver', gems: [{ of: 'warm', shape: null, min: 70 }] },
  { item: 'necklace', metal: 'silver', gems: [1, 2, 3].map(() => ({ of: 'blue', shape: null, min: 70 })) },
  { item: 'armband', metal: 'gold', gems: [1, 2, 3].map(() => ({ of: 'green', shape: null, min: 85 })) },
  { item: 'crown', metal: 'gold', gems: (['ruby', 'sapphire', 'diamond'] as const).map((of) => ({ of, shape: null, min: 85 })) },
];

// ---------------------------------------------------------------- new orders

export type Kind = keyof (typeof BALANCE.guild.kinds)[number];
const KINDS = Object.keys(BALANCE.guild.kinds[0]) as Kind[];
/** Can be done with the very next stone, or soon after. */
const EASY: readonly Kind[] = ['cut', 'colour'];

/** Pieces that are ordered with gems in them. */
const JEWELS: readonly (readonly Item[])[] = [
  [],
  ['ring', 'pendant', 'earrings'],
  ['ring', 'pendant', 'earrings', 'brooch', 'trilogy', 'bracelet'],
  ['ring', 'pendant', 'earrings', 'brooch', 'trilogy', 'bracelet', 'necklace', 'armband'],
  ['pendant', 'earrings', 'brooch', 'trilogy', 'bracelet', 'necklace', 'armband', 'crown'],
];
const PLAIN: readonly (readonly Item[])[] = [['charm', 'band'], ['charm', 'band', 'chain']];
const at = <T>(list: readonly T[], rank: number): T => list[Math.min(rank, list.length - 1)]!;

export const minOf = (grade: 'S' | 'A' | 'B' | 'C' | 'D'): number => GRADE_BANDS.find((b) => b.grade === grade)!.min;
const GRADES = ['D', 'C', 'B', 'A', 'S'] as const;

export interface Demand {
  rank: number;
  open: readonly Shaft[];
  /** What is on the board already: nobody asks for the same thing twice. */
  board: readonly Order[];
  /** Orders that ever came in. The first few show the ropes. */
  made: number;
  random: Rng;
}

const sameWish = (a: Want, b: Want): boolean =>
  a.item === b.item && a.metal === b.metal && a.gems.length === b.gems.length && a.gems[0]?.of === b.gems[0]?.of && a.gems[0]?.shape === b.gems[0]?.shape;

/** Within reach without luck: any species or a colour, or plain metal. */
export function isEasy(want: Want): boolean {
  return want.gems.length === 0 || (want.item === null && (want.gems[0]!.of === null || (isFamily(want.gems[0]!.of) && want.gems[0]!.shape === null)));
}

/** The species that may be asked for by name, with their best chance in the open shafts. */
export function askable(open: readonly Shaft[]): Partial<Record<Species, number>> {
  const best = SPECIES.map((s) => [s, chanceIn(bestShaft(s, open), s)] as const);
  return Object.fromEntries(best.filter(([, c]) => c >= BALANCE.guild.minChance));
}

function wish(kind: Kind, d: Demand): Want {
  const rnd = d.random;
  const colour = () => pickWeighted(rnd, FAMILIES, Object.fromEntries(FAMILIES.map((f) => [f, chanceIn(bestShaft(f, d.open), f)])) as Record<Family, number>);
  const names = askable(d.open);
  const species = () => pickWeighted(rnd, Object.keys(names) as Species[], names as Record<Species, number>);
  const grade = () => minOf(pickWeighted(rnd, GRADES, at(BALANCE.guild.grades, d.rank)));
  const metal = () => pickWeighted(rnd, METALS, at(BALANCE.guild.metals, d.rank));
  const gem = (of: GemWant['of'], cut: boolean): Want => ({ item: null, metal: null, gems: [{ of, shape: cut ? pick(rnd, SHAPES) : null, min: grade() }] });
  switch (kind) {
    case 'cut':
      return gem(null, true);
    case 'colour':
      return gem(colour(), false);
    case 'species':
      return gem(species(), false);
    case 'colourCut':
      return gem(colour(), true);
    case 'speciesCut':
      return gem(species(), true);
    case 'plain':
      return { item: pick(rnd, at(PLAIN, d.rank)), metal: metal(), gems: [] };
    case 'jewel': {
      const item = pick(rnd, at(JEWELS, d.rank));
      const { slots } = ITEM_INFO[item];
      const how = rnd();
      const of = how < 0.25 ? null : how < 0.8 ? colour() : species();
      // a matching set is hard enough: its gems may be one grade less
      const min = grade();
      const easier = GRADE_BANDS.find((b) => b.min < min && b.min >= minOf('D'))?.min ?? min;
      return { item, metal: metal(), gems: Array.from({ length: slots }, () => ({ of, shape: null, min: slots > 1 ? easier : min })) };
    }
  }
}

/** How hard an order is, 1 to 3. */
export function starsFor(want: Want): number {
  const g = want.gems[0];
  if (!g) return 1;
  let n = 1;
  if (want.item !== null) n += want.gems.length > 1 ? 2 : 1;
  if (g.of !== null && !isFamily(g.of)) n += 1;
  if (g.of !== null && g.shape !== null) n += 1;
  if (g.min >= minOf('A')) n += 1;
  return Math.min(3, n);
}

/** What the plainest thing that will do is worth: the measure for the bonus. */
export function worthOf(want: Want, open: readonly Shaft[]): number {
  const gem = (g: GemWant) => {
    const base = g.of === null ? BALANCE.guild.anyGem : isFamily(g.of) ? averageBase(bestShaft(g.of, open), g.of) : BALANCE.market.base[g.of];
    return base * scoreFactor(g.min + 5);
  };
  const metal = want.item && want.metal ? castingPrice({ metal: want.metal, item: want.item, volume: ITEM_INFO[want.item].volume }) : 0;
  return metal + want.gems.reduce((n, g) => n + gem(g), 0);
}

export function bonusFor(want: Want, rank: number, open: readonly Shaft[]): number {
  const { perStar, share } = BALANCE.guild;
  return Math.round((perStar * starsFor(want) * (rank + 1) + share * worthOf(want, open)) / 5) * 5;
}

/** The first board: any gem at all, one in a given cut, and something from the forge. */
function lesson(d: Demand): Want | null {
  if (d.made === 0) return { item: null, metal: null, gems: [{ of: null, shape: null, min: minOf('D') }] };
  if (d.made === 1) return { ...wish('cut', d), gems: [{ of: null, shape: pick(d.random, SHAPES), min: minOf('D') }] };
  return d.made === 2 ? wish('plain', d) : null;
}

/** Somebody walks in. */
export function newOrder(d: Demand): Omit<Order, 'id'> {
  const weights = at(BALANCE.guild.kinds, d.rank) as Record<Kind, number>;
  // there is always something on the board that needs no luck
  const kinds = d.board.some((o) => isEasy(o.want)) ? KINDS : EASY;
  let want = lesson(d) ?? wish(pickWeighted(d.random, kinds, weights), d);
  for (let i = 0; i < 20 && d.board.some((o) => sameWish(o.want, want)); i++) want = wish(pickWeighted(d.random, kinds, weights), d);
  const here = new Set(d.board.map((o) => o.client));
  const free = Array.from({ length: CLIENTS }, (_, i) => i).filter((c) => !here.has(c));
  return { client: pick(d.random, free), want, stars: starsFor(want), bonus: bonusFor(want, d.rank, d.open) };
}
