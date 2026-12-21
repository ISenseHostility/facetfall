/** Small deterministic PRNG helpers. Rules never call Math.random directly. */

export type Rng = () => number;

/** mulberry32 step: returns [value in [0,1), next state]. */
export function mulberryStep(state: number): [number, number] {
  const next = (state + 0x6d2b79f5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

export function mulberry32(seed: number): Rng {
  let s = seed | 0;
  return () => {
    const [v, n] = mulberryStep(s);
    s = n;
    return v;
  };
}

/** Stable 32-bit hash of integers, for per-facet / per-pixel variation. */
export function hash32(...parts: number[]): number {
  let h = 0x811c9dc5;
  for (const p of parts) {
    h ^= p | 0;
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

export function hashUnit(...parts: number[]): number {
  return hash32(...parts) / 4294967296;
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  const i = Math.min(items.length - 1, Math.floor(rng() * items.length));
  return items[i] as T;
}

/** Pick with one draw, each item as likely as its weight. */
export function pickWeighted<T extends string>(rng: Rng, items: readonly T[], weights: Readonly<Record<T, number>>): T {
  let total = 0;
  for (const it of items) total += weights[it];
  let r = rng() * total;
  for (const it of items) {
    r -= weights[it];
    if (r < 0) return it;
  }
  return items[items.length - 1] as T;
}
