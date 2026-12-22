import { BALANCE } from './balance';
import { decodeMask, type Mask } from './masks';
import { hash32, mulberry32 } from './rng';
import { ROUGH, SHELLS } from '../generated/masks';
import { ORE_MASKS } from '../generated/metals';
import type { Species } from './types';

/**
 * A sealed stone's shell, split into ~10 contiguous patches in native sprite
 * coordinates (32x32). patch[i] = patch id, or -1 where there is no shell.
 */
export interface ShellLayout {
  w: number;
  h: number;
  variant: number;
  patch: Int16Array;
  count: number;
  area: number[];
}

export const SHELL_VARIANTS = SHELLS.length;

export function shellMask(variant: number): Mask {
  return decodeMask(SHELLS[variant % SHELLS.length]!);
}

export function gemMask(species: Species): Mask {
  return decodeMask(ROUGH[species]!);
}

/** Raw ore comes in a few shapes, broken up the same way as a shell. */
export const ORE_VARIANTS = ORE_MASKS.length;

export function oreMask(variant: number): Mask {
  return decodeMask(ORE_MASKS[variant % ORE_MASKS.length]!);
}

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const layoutCache = new Map<string, ShellLayout>();

export function buildShell(seed: number, variant: number): ShellLayout {
  return cachedPatches(`${seed}:${variant}`, shellMask(variant), variant, hash32(seed, variant, 0x5e11));
}

/** The areas a lump of ore breaks into, one per hammer blow. */
export function buildOre(seed: number, variant: number): ShellLayout {
  return cachedPatches(`ore:${seed}:${variant}`, oreMask(variant), variant, hash32(seed, variant, 0x0e1d));
}

function cachedPatches(key: string, m: Mask, variant: number, rngSeed: number): ShellLayout {
  const hit = layoutCache.get(key);
  if (hit) return hit;
  const layout = splitIntoPatches(m, variant, rngSeed);
  layoutCache.set(key, layout);
  return layout;
}

function splitIntoPatches(m: Mask, variant: number, rngSeed: number): ShellLayout {
  const { w, h } = m;
  const pix: number[] = [];
  for (let i = 0; i < w * h; i++) if (m.data[i]) pix.push(i);
  const rng = mulberry32(rngSeed);
  const k = BALANCE.smash.patchTarget;

  // k-means++ style seeding, then Lloyd relaxation for compact, even patches.
  const cx: number[] = [];
  const cy: number[] = [];
  const first = pix[Math.floor(rng() * pix.length)]!;
  cx.push(first % w);
  cy.push(Math.floor(first / w));
  while (cx.length < k) {
    let total = 0;
    const d2 = pix.map((p) => {
      const x = p % w;
      const y = Math.floor(p / w);
      let best = Infinity;
      for (let j = 0; j < cx.length; j++) best = Math.min(best, (x - cx[j]!) ** 2 + (y - cy[j]!) ** 2);
      total += best;
      return best;
    });
    let r = rng() * total;
    let chosen = pix[pix.length - 1]!;
    for (let i = 0; i < pix.length; i++) {
      r -= d2[i]!;
      if (r <= 0) {
        chosen = pix[i]!;
        break;
      }
    }
    cx.push(chosen % w);
    cy.push(Math.floor(chosen / w));
  }
  const label = new Int16Array(w * h).fill(-1);
  for (let it = 0; it <= BALANCE.smash.lloydIterations; it++) {
    const sx = new Array<number>(k).fill(0);
    const sy = new Array<number>(k).fill(0);
    const n = new Array<number>(k).fill(0);
    for (const p of pix) {
      const x = p % w;
      const y = Math.floor(p / w);
      let best = 0;
      let bd = Infinity;
      for (let j = 0; j < k; j++) {
        const d = (x - cx[j]!) ** 2 + (y - cy[j]!) ** 2;
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      label[p] = best;
      sx[best]! += x;
      sy[best]! += y;
      n[best]! += 1;
    }
    for (let j = 0; j < k; j++) {
      if (n[j]! > 0) {
        cx[j] = sx[j]! / n[j]!;
        cy[j] = sy[j]! / n[j]!;
      }
    }
  }

  // Keep only the largest 4-connected piece of each label; hand stray islands to a neighbour.
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    const seen = new Uint8Array(w * h);
    const comps = new Map<number, number[][]>();
    for (const p of pix) {
      if (seen[p]) continue;
      const lab = label[p]!;
      const comp: number[] = [];
      const stack = [p];
      seen[p] = 1;
      while (stack.length) {
        const q = stack.pop()!;
        comp.push(q);
        const x = q % w;
        const y = Math.floor(q / w);
        for (const [dx, dy] of N4) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nq = ny * w + nx;
          if (!seen[nq] && label[nq] === lab) {
            seen[nq] = 1;
            stack.push(nq);
          }
        }
      }
      const list = comps.get(lab) ?? [];
      list.push(comp);
      comps.set(lab, list);
    }
    for (const [lab, list] of comps) {
      if (list.length < 2) continue;
      list.sort((a, b) => b.length - a.length);
      for (const comp of list.slice(1)) {
        const target = bestNeighbour(comp, label, w, h, lab);
        if (target >= 0) {
          for (const q of comp) label[q] = target;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  // Merge patches that are too small or too thin to hit comfortably.
  for (let guard = 0; guard < 32; guard++) {
    const groups = new Map<number, number[]>();
    for (const p of pix) {
      const lab = label[p]!;
      const g = groups.get(lab) ?? [];
      g.push(p);
      groups.set(lab, g);
    }
    let worst: number | null = null;
    let worstScore = Infinity;
    for (const [lab, g] of groups) {
      const core = coreCount(g, label, w, h, lab);
      if (g.length < BALANCE.smash.minPatchArea || core < 6) {
        const s = g.length + core;
        if (s < worstScore) {
          worstScore = s;
          worst = lab;
        }
      }
    }
    if (worst === null || groups.size <= 2) break;
    const g = groups.get(worst)!;
    const target = bestNeighbour(g, label, w, h, worst);
    if (target < 0) break;
    for (const q of g) label[q] = target;
  }

  // Relabel 0..count-1 in reading order so ids are stable and compact.
  const remap = new Map<number, number>();
  const patch = new Int16Array(w * h).fill(-1);
  for (let i = 0; i < w * h; i++) {
    const lab = label[i]!;
    if (lab < 0) continue;
    if (!remap.has(lab)) remap.set(lab, remap.size);
    patch[i] = remap.get(lab)!;
  }
  const area = new Array<number>(remap.size).fill(0);
  for (let i = 0; i < w * h; i++) if (patch[i]! >= 0) area[patch[i]!]! += 1;
  return { w, h, variant, patch, count: remap.size, area };
}

function bestNeighbour(comp: number[], label: Int16Array, w: number, h: number, self: number): number {
  const border = new Map<number, number>();
  for (const q of comp) {
    const x = q % w;
    const y = Math.floor(q / w);
    for (const [dx, dy] of N4) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const l = label[ny * w + nx]!;
      if (l >= 0 && l !== self) border.set(l, (border.get(l) ?? 0) + 1);
    }
  }
  let best = -1;
  let bn = 0;
  for (const [l, n] of border) {
    if (n > bn || (n === bn && l < best)) {
      bn = n;
      best = l;
    }
  }
  return best;
}

/** Pixels whose whole 3x3 neighbourhood is the same patch: a measure of thickness. */
export function coreCount(g: number[], label: Int16Array, w: number, h: number, lab: number): number {
  let n = 0;
  for (const q of g) {
    const x = q % w;
    const y = Math.floor(q / w);
    let ok = true;
    for (let dy = -1; dy <= 1 && ok; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || label[ny * w + nx] !== lab) {
          ok = false;
          break;
        }
      }
    if (ok) n++;
  }
  return n;
}

export type StrikeTarget = { kind: 'rock'; patch: number } | { kind: 'gem' } | { kind: 'empty' };

/**
 * Classify a press from what is visible right now (before the strike lands):
 * intact shell -> rock, else opaque rough gem pixel -> gem, else empty. Ore has no
 * gem in it (null).
 */
export function classify(
  layout: ShellLayout,
  gem: Mask | null,
  removed: ReadonlySet<number>,
  x: number,
  y: number,
): StrikeTarget {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return { kind: 'empty' };
  if (x < 0 || y < 0 || x >= layout.w || y >= layout.h) return { kind: 'empty' };
  const i = y * layout.w + x;
  const p = layout.patch[i]!;
  if (p >= 0 && !removed.has(p)) return { kind: 'rock', patch: p };
  if (gem?.data[i]) return { kind: 'gem' };
  return { kind: 'empty' };
}

/** Pixels of rock still standing. */
export function remainingRock(layout: ShellLayout, removed: ReadonlySet<number>): number {
  let n = 0;
  for (let p = 0; p < layout.count; p++) if (!removed.has(p)) n += layout.area[p]!;
  return n;
}
