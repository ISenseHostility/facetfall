import type { FacetResult, Shape, Species, Stone } from '../../core/types';
import { BALANCE } from '../../core/balance';
import { facetGrade, SHAPE_INFO } from '../../core/cut';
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
  moonstone: 'Moonstone',
  labradorite: 'Labradorite',
  tourmaline: 'Tourmaline',
  citrine: 'Citrine',
  peridot: 'Peridot',
  tanzanite: 'Tanzanite',
  moissanite: 'Moissanite',
  pinkdiamond: 'Pink diamond',
};

/** "a ruby" / "an emerald", or "Ruby" when capitalised. */
export function speciesName(s: Species, capital = false): string {
  if (capital) return NAMES[s];
  const n = NAMES[s].toLowerCase();
  return /^[aeiou]/.test(n) ? `an ${n}` : `a ${n}`;
}

/** The dearest species are flagged when they are revealed; null for the rest. */
export function rareLabel(s: Species): 'Very rare' | 'Ultra rare' | null {
  if ((BALANCE.ultraRare as readonly string[]).includes(s)) return 'Ultra rare';
  return (BALANCE.veryRare as readonly string[]).includes(s) ? 'Very rare' : null;
}

/** "8 perfect · 1 okay · 1 rough", leaving out grades with none. */
export function facetSummary(facets: readonly FacetResult[]): string {
  const n = { perfect: 0, okay: 0, rough: 0 };
  for (const f of facets) n[facetGrade(f)]++;
  const parts = (['perfect', 'okay', 'rough'] as const).filter((k) => n[k] > 0).map((k) => `${n[k]} ${k}`);
  return parts.length ? parts.join(' · ') : 'none';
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
