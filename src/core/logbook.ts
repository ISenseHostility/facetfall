import { scoreOf } from './score';
import { SHAPES, SPECIES, type Logbook, type Shape, type Species, type Stone } from './types';

/** Every species in every cut. */
export const LOGBOOK_SIZE = SPECIES.length * SHAPES.length;

/** Best score of a species in a cut, or null when it was never finished. */
export function bestOf(book: Logbook, species: Species, shape: Shape): number | null {
  return book[species]?.[shape] ?? null;
}

/** How many cuts of a species are in the book, or of all of them together. */
export function countLogged(book: Logbook, species?: Species): number {
  if (species) return Object.keys(book[species] ?? {}).length;
  return SPECIES.reduce((n, s) => n + countLogged(book, s), 0);
}

/** Write down a gem the player finished. Only the best score of each cut stays. */
export function logGem(book: Logbook, stone: Stone): 'new' | 'better' | null {
  const { species } = stone;
  const { shape } = stone.cut;
  if (stone.origin !== 'mined' || stone.stage !== 'finished' || !shape) return null;
  const score = scoreOf(stone);
  const before = bestOf(book, species, shape);
  if (before !== null && before >= score) return null;
  (book[species] ??= {})[shape] = score;
  return before === null ? 'new' : 'better';
}
