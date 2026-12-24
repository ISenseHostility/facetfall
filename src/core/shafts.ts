import { BALANCE } from './balance';
import { FAMILIES, SHAFTS, SPECIES, type Family, type Shaft, type Species } from './types';

export const FAMILY_OF: Record<Species, Family> = {
  garnet: 'warm', citrine: 'warm', topaz: 'warm', agate: 'warm', ruby: 'warm',
  aquamarine: 'blue', turquoise: 'blue', labradorite: 'blue', lapis: 'blue', sapphire: 'blue',
  peridot: 'green', tourmaline: 'green', amethyst: 'green', tanzanite: 'green', emerald: 'green',
  moonstone: 'pale', opal: 'pale', moissanite: 'pale', diamond: 'pale', pinkdiamond: 'pale',
};

/** The species of a colour, cheapest first. */
export const SPECIES_IN = Object.fromEntries(
  FAMILIES.map((f) => [f, SPECIES.filter((s) => FAMILY_OF[s] === f).sort((a, b) => BALANCE.market.base[a] - BALANCE.market.base[b])]),
) as Record<Family, Species[]>;

/** What each shaft is rich in. The hillside has a bit of everything. */
export const LODE_OF: Record<Shaft, Family | null> = { hill: null, ember: 'warm', gallery: 'blue', fern: 'green', star: 'pale' };

export type Odds = Readonly<Record<Species, number>>;

const total = (o: Odds): number => SPECIES.reduce((n, s) => n + o[s], 0);

/** How often each species comes out of a shaft: relative weights, like `BALANCE.rarity`. */
export const ODDS = Object.fromEntries(
  SHAFTS.map((shaft): [Shaft, Odds] => {
    if (shaft === 'hill') return [shaft, BALANCE.rarity];
    const lode: Partial<Record<Species, number>> = BALANCE.shafts[shaft].lode;
    const rest = SPECIES.filter((s) => lode[s] === undefined);
    const room = 1000 - Object.values(lode).reduce((a, b) => a + b, 0);
    const usual = rest.reduce<number>((n, s) => n + BALANCE.rarity[s], 0);
    return [shaft, Object.fromEntries(SPECIES.map((s) => [s, lode[s] ?? (BALANCE.rarity[s] / usual) * room])) as Odds];
  }),
) as Record<Shaft, Odds>;

/** Chance per stone of a species, or of any gem of a colour. */
export function chanceIn(shaft: Shaft, of: Species | Family): number {
  const odds = ODDS[shaft];
  const which = SPECIES.filter((s) => s === of || FAMILY_OF[s] === of);
  return which.reduce((n, s) => n + odds[s], 0) / total(odds);
}

/** The open shaft that gives the most of something. */
export function bestShaft(of: Species | Family, open: readonly Shaft[]): Shaft {
  return open.reduce((a, b) => (chanceIn(b, of) > chanceIn(a, of) ? b : a), open[0] ?? 'hill');
}

/** Base price of the average stone, of a colour or of all that comes out. */
export function averageBase(shaft: Shaft, family?: Family): number {
  const odds = ODDS[shaft];
  const which: readonly Species[] = family ? SPECIES_IN[family] : SPECIES;
  return which.reduce((n, s) => n + odds[s] * BALANCE.market.base[s], 0) / which.reduce((n, s) => n + odds[s], 0);
}
