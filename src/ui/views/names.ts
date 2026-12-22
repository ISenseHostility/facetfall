import type { FacetResult, GemSlot, Ingot, Metal, Method, OreLot, OreStage, Piece, Shape, Species, Stone } from '../../core/types';
import { BALANCE } from '../../core/balance';
import { facetGrade, SHAPE_INFO } from '../../core/cut';
import { cm3, ITEM_INFO, METAL_INFO } from '../../core/metal';
import { slotEmpty } from '../../core/setting';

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

/**
 * What a stone is called wherever it is mentioned: "Unknown geode", "Ruby geode",
 * "Rough ruby", "Pear ruby". IDs are for the save only and never shown.
 */
export function stoneName(s: Stone): string {
  if (s.stage === 'sealed') return 'Unknown geode';
  if (s.stage === 'opening') return `${NAMES[s.species]} geode`;
  const gem = NAMES[s.species].toLowerCase();
  return s.stage === 'rough' || !s.cut.shape ? `Rough ${gem}` : `${shapeName(s.cut.shape)} ${gem}`;
}

export function originText(stone: Stone): string {
  if (stone.origin === 'mined') return stone.boughtFor ? `Mined by you · bought back for ${stone.boughtFor}` : 'Mined by you';
  return stone.boughtFor ? `Bought from the merchant for ${stone.boughtFor}` : 'Merchant stock';
}

export function metalName(m: Metal, capital = false): string {
  const n = METAL_INFO[m].name;
  return capital ? n : n.toLowerCase();
}

const STAGE_NAME: Record<OreStage, (metal: string) => string> = {
  raw: (m) => `${m} ore`,
  gravel: (m) => `${m} gravel`,
  dust: (m) => `${m} dust`,
  sifted: (m) => `Sifted ${m.toLowerCase()} dust`,
  concentrate: (m) => `${m} concentrate`,
};

/** "Copper ore", "Copper gravel", … whatever is left of the lump by now. */
export function lotName(lot: OreLot): string {
  return STAGE_NAME[lot.stage](metalName(lot.metal, true));
}

/** "26% metal, 10.00 cm³ lump": what its grade said when it was whole. */
export function lumpText(lot: Pick<OreLot, 'grade' | 'size'>): string {
  return `${Math.round(BALANCE.ore.gradeShare[lot.grade] * 100)}% metal, ${cm3(lot.size)} lump`;
}

export const METHOD_NAME: Record<Method, string> = { pan: 'Panning', magnet: 'Magnet', froth: 'Froth flotation' };

/** "Gold ingot" */
export function ingotName(i: Pick<Ingot, 'metal'>): string {
  return `${metalName(i.metal, true)} ingot`;
}

/** "Silver ring" */
export function pieceName(p: Pick<Piece, 'metal' | 'item'>): string {
  return `${metalName(p.metal, true)} ${ITEM_INFO[p.item].name.toLowerCase()}`;
}

/** "2 gem slots, 1 set", or "No gem slots". */
export function slotsText(slots: readonly GemSlot[]): string {
  if (!slots.length) return 'No gem slots';
  const n = slots.filter((s) => !slotEmpty(s)).length;
  return `${n} of ${slots.length} gem${slots.length > 1 ? 's' : ''} set`;
}
