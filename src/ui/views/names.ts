import type { Shape, Species, Stone } from '../../core/types';
import { BALANCE } from '../../core/balance';
import { SHAPE_INFO } from '../../core/cut';
import { h } from '../dom';

const NAMES: Record<Species, string> = {
  ruby: 'Ruby',
  sapphire: 'Sapphire',
  emerald: 'Emerald',
  amethyst: 'Amethyst',
  diamond: 'Diamond',
  topaz: 'Topaz',
  garnet: 'Garnet',
  aquamarine: 'Aquamarine',
  opal: 'Opal',
  turquoise: 'Turquoise',
  agate: 'Agate',
  lapis: 'Lapis lazuli',
};

/** "a ruby" / "an emerald", or "Ruby" when capitalised. */
export function speciesName(s: Species, capital = false): string {
  if (capital) return NAMES[s];
  const n = NAMES[s].toLowerCase();
  return /^[aeiou]/.test(n) ? `an ${n}` : `a ${n}`;
}

/** Diamond and ruby: flagged when they are revealed. */
export function isVeryRare(s: Species): boolean {
  return (BALANCE.veryRare as readonly string[]).includes(s);
}

export function shapeName(s: Shape | null): string {
  return s ? SHAPE_INFO[s].label : 'Uncut';
}

export function stoneTitle(stone: Stone): string {
  return `${NAMES[stone.species]} · ${shapeName(stone.cut.shape)}`;
}

export function originText(stone: Stone): string {
  if (stone.origin === 'mined') return stone.boughtFor ? `Mined by you · bought back for ${stone.boughtFor}` : 'Mined by you';
  return stone.boughtFor ? `Bought from the merchant for ${stone.boughtFor}` : 'Merchant stock';
}

/** A stone ID in the label face: Pixelify draws 5 like S and 8 like B. */
export function idTag(id: string): HTMLSpanElement {
  return h('span', { class: 'stone-id' }, id);
}
