/** What people ask for, in words and pictures. */
import { ITEM_INFO } from '../core/metal';
import { isFamily } from '../core/orders';
import { gradeOf, scoreOf } from '../core/score';
import { SPECIES_IN } from '../core/shafts';
import { newSlot } from '../core/setting';
import type { Candidate } from '../core/guild';
import type { Family, GemSlot, GemWant, Shaft, Species, Stone, Tool, Want } from '../core/types';
import { shapePreview, stoneIcon } from './art';
import { castIcon, pieceIcon } from './metalArt';
import { pieceName, shapeName, speciesName, stoneName } from './views/names';

/** As many as `CLIENTS` in core/orders.ts. */
export const CLIENT_LIST: readonly { name: string; says: string }[] = [
  { name: 'Maud the beekeeper', says: 'My bees like it when I sparkle.' },
  { name: 'Captain Orla', says: 'Something to hold on to in a storm.' },
  { name: 'Bram the baker', says: 'It is for an anniversary. Do not tell a soul.' },
  { name: 'Judge Ferrow', says: 'I will look at it very closely.' },
  { name: 'Nim, a travelling actor', says: 'It has to shine as far as the back row.' },
  { name: 'Old Tobias', says: 'My grandmother had one just like it.' },
  { name: 'Doctor Quill', says: 'For science. Mostly.' },
  { name: 'Isolde from the lighthouse', says: 'I want to see how it takes the light.' },
  { name: 'The Pettigrew twins', says: 'We only had to argue about the colour.' },
  { name: 'Hob the ferryman', says: 'I have saved a whole summer for this.' },
  { name: 'Lady Ashdown', says: 'I trust you can keep a secret.' },
  { name: 'Wren the clockmaker', says: 'Precise work, please. I notice things.' },
  { name: 'Professor Lindqvist', says: 'My collection has a gap exactly this size.' },
  { name: 'Mina the innkeeper', says: 'The guests stare at the wallpaper. Help me.' },
  { name: 'Corporal Dunn', says: 'I am going to ask somebody a question.' },
  { name: 'A stranger in a green hat', says: 'No names. Just the goods.' },
];

const COLOUR: Record<Family, string> = { warm: 'warm', blue: 'blue', green: 'green or violet', pale: 'pale' };
/** "warm gems" */
export const familyName = (f: Family): string => COLOUR[f];

/** "garnet, citrine, topaz, agate or ruby" */
export function familyList(f: Family, word: 'or' | 'and' = 'or'): string {
  const names = SPECIES_IN[f].map((s) => speciesName(s, true).toLowerCase());
  return `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`;
}

export const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const bare = (s: Species): string => speciesName(s, true).toLowerCase();

function plural(s: Species): string {
  const n = bare(s);
  if (s === 'lapis') return n;
  return n.endsWith('y') ? `${n.slice(0, -1)}ies` : n.endsWith('z') ? `${n}es` : `${n}s`;
}

/** "a blue gem", "3 rubies", "any gem" */
function gemsText(gems: readonly GemWant[]): string {
  const { of } = gems[0]!;
  const n = gems.length;
  if (gems.some((g) => g.of !== of)) {
    const each = gems.map((g) => (g.of && !isFamily(g.of) ? speciesName(g.of) : 'a gem'));
    return `${each.slice(0, -1).join(', ')} and ${each.at(-1)}`;
  }
  if (of === null) return n > 1 ? `any ${n} gems` : 'any gem';
  if (isFamily(of)) return n > 1 ? `${n} ${COLOUR[of]} gems` : `a ${COLOUR[of]} gem`;
  return n > 1 ? `${n} ${plural(of)}` : speciesName(of);
}

/** "Any gem, pear cut", "Ruby", "Silver ring with a blue gem" */
export function wantTitle(w: Want): string {
  const [g] = w.gems;
  if (w.item) {
    const piece = w.metal ? pieceName({ metal: w.metal, item: w.item }) : ITEM_INFO[w.item].name;
    return g ? `${piece} with ${gemsText(w.gems)}` : piece;
  }
  const what = g!.of === null ? 'Any gem' : isFamily(g!.of) ? `${capital(COLOUR[g!.of])} gem` : speciesName(g!.of, true);
  return g!.shape ? `${what}, ${shapeName(g!.shape).toLowerCase().replace(/ cut$/, '')} cut` : what;
}

/** Which species will do, when a colour is asked for. */
export function wantHelp(w: Want): string | null {
  const of = w.gems[0]?.of ?? null;
  return isFamily(of) ? capital(familyList(of)) : null;
}

/** The lowest grade that will do, or null for a piece without gems. */
export const wantGrade = (w: Want): string | null => (w.gems[0] ? gradeOf(w.gems[0].min) : null);

/** What to paint for a colour: a few of its gems, as different as they come. */
const SAMPLES: Record<Family, readonly Species[]> = {
  warm: ['ruby', 'citrine', 'topaz'],
  blue: ['sapphire', 'aquamarine', 'lapis'],
  green: ['emerald', 'amethyst', 'peridot'],
  pale: ['diamond', 'opal', 'moonstone'],
};

function sample(g: GemWant, n: number): Species {
  if (g.of === null) return 'diamond';
  return isFamily(g.of) ? SAMPLES[g.of][n % 3]! : g.of;
}

/** Any gem at all is shown without its colour. */
export function wantIcon(w: Want, cls: string): HTMLCanvasElement {
  const any = w.gems.length > 0 && w.gems.every((g) => g.of === null);
  const look = any ? `${cls} colourless` : cls;
  if (!w.item) return shapePreview(sample(w.gems[0]!, 0), w.gems[0]!.shape ?? 'cushion', look);
  const metal = w.metal ?? 'silver';
  if (!w.gems.length) return castIcon(metal, w.item, cls);
  const slots: GemSlot[] = w.gems.map((_, n) => ({ ...newSlot(), stoneId: String(n), style: 'flush', bars: ['perfect'] }));
  // no such gems exist: only what the picture needs to know about them
  const gem = (n: number) => ({ species: sample(w.gems[n]!, n), cut: { shape: w.gems[n]!.shape ?? 'cushion', facets: [] } }) as unknown as Stone;
  return pieceIcon({ metal, item: w.item, slots }, (s) => gem(Number(s.stoneId)), cls);
}

/** A gem or a piece out of the workshop: "Pear ruby, score 91", "Silver ring". */
export function thingName(c: Pick<Candidate, 'stone' | 'piece'>): string {
  return c.stone ? `${stoneName(c.stone)}, score ${scoreOf(c.stone)}` : pieceName(c.piece!);
}

export function thingIcon(c: Pick<Candidate, 'stone' | 'piece'>, gemIn: (s: GemSlot) => Stone | null, cls: string): HTMLCanvasElement {
  return c.stone ? stoneIcon(c.stone, cls) : pieceIcon(c.piece!, gemIn, cls);
}

// ---------------------------------------------------------------- shafts and tools

export const SHAFT_INFO: Record<Shaft, { name: string; wall: string; icon: string; dust: readonly string[] }> = {
  hill: { name: 'Hillside', wall: 'wallface', icon: 'geode16', dust: ['#5e4c74', '#7a6178', '#a07e74', '#cfa577', '#3a2e55'] },
  ember: { name: 'Ember shaft', wall: 'wall_ember', icon: 'rough_ruby', dust: ['#7a3a29', '#a86040', '#cc8250', '#f0b070', '#48211b'] },
  gallery: { name: 'Blue gallery', wall: 'wall_gallery', icon: 'rough_sapphire', dust: ['#36547c', '#5c84a6', '#86acc4', '#bcdce4', '#1d2f4e'] },
  fern: { name: 'Fern hollow', wall: 'wall_fern', icon: 'rough_emerald', dust: ['#3b6541', '#66955c', '#94b876', '#cce0a0', '#203b27'] },
  star: { name: 'Star vault', wall: 'wall_star', icon: 'rough_diamond', dust: ['#464664', '#747498', '#a0a0c0', '#dcdcf0', '#26263c'] },
};

export const TOOL_INFO: Record<Tool, { name: string; icon: string; does: (v: number) => string }> = {
  pick: { name: 'Pickaxe', icon: 'i_pick', does: (v) => `${v} taps fill the meter` },
  powder: { name: 'Blasting powder', icon: 't_powder', does: (v) => (v ? `${Math.round(v * 100)}% chance of a second geode` : 'one geode at a time') },
  chisel: { name: 'Fine chisel', icon: 't_chisel', does: (v) => `hitting the gem costs ${v} points` },
  wheel: { name: 'Cutting wheel', icon: 't_wheel', does: (v) => (v ? `green on the cutting bar +${v}` : 'normal green on the cutting bar') },
  paste: { name: 'Polishing paste', icon: 't_paste', does: (v) => (v > 1 ? `polishing goes ${v}× as fast` : 'polishing at normal speed') },
  mill: { name: 'Water mill', icon: 'i_grind', does: (v) => (v > 1 ? `grinding and sieving go ${v}× as fast` : 'grinding and sieving by hand') },
  lining: { name: 'Furnace lining', icon: 'i_smelt', does: (v) => (v ? `green on the furnace +${v}` : 'normal green on the furnace') },
  loupe: { name: 'Loupe', icon: 't_loupe', does: (v) => (v ? `green when setting gems +${v}` : 'normal green when setting gems') },
  board: { name: 'Order board', icon: 't_board', does: (v) => `${v} orders at a time` },
};
