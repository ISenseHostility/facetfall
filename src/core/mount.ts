/**
 * How a gem sits in a finished piece, in whole pixels of the piece's 32x32 sprite: the
 * real outline of its cut shrunk to the slot, and where the prongs hold it. The metal is
 * drawn around this outline (see metalArt.ts).
 */
import type { SlotSpot } from '../generated/metals';
import { cutsOf, insideCuts, SHAPE_INFO, targetCut, type Cut } from './cut';
import type { FacetResult, Shape } from './types';

/** A gem outline: `mask` is `w` x `h` pixels with its top left at (x, y) of the sprite. */
export interface GemFit {
  x: number;
  y: number;
  w: number;
  h: number;
  mask: Uint8Array;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Farthest corner from the middle of the box. */
  reach: number;
}

const cleanCuts = (shape: Shape): Cut[] => Array.from({ length: SHAPE_INFO[shape].facets }, (_, e) => targetCut(shape, e));

const boxes = new Map<Shape, Box>();

/** Bounds of a clean cut around the gem centre, at workpiece size. */
export function cutBox(shape: Shape): Box {
  const hit = boxes.get(shape);
  if (hit) return hit;
  const cuts = cleanCuts(shape);
  const b: Box = { x0: 99, y0: 99, x1: -99, y1: -99, reach: 0 };
  const inside: [number, number][] = [];
  for (let y = -12; y <= 12; y += 0.125)
    for (let x = -12; x <= 12; x += 0.125) {
      if (!insideCuts(cuts, x, y)) continue;
      inside.push([x, y]);
      b.x0 = Math.min(b.x0, x);
      b.x1 = Math.max(b.x1, x);
      b.y0 = Math.min(b.y0, y);
      b.y1 = Math.max(b.y1, y);
    }
  for (const [x, y] of inside) b.reach = Math.max(b.reach, Math.hypot(x - (b.x0 + b.x1) / 2, y - (b.y0 + b.y1) / 2));
  boxes.set(shape, b);
  return b;
}

/** Nearest whole number to v that is even or odd. */
const parity = (v: number, odd: boolean): number => (odd ? 2 * Math.round((v - 1) / 2) + 1 : 2 * Math.round(v / 2));

/** A pixel belongs to the gem when this much of it is covered. Just under half keeps the points of slim cuts. */
const COVER = 0.42;
const SUB = 6;
/** Square cuts are drawn a little smaller, so that their corners stay within this many times d/2. */
const CORNER = 1.24;

/** The outline of a gem in a slot, missed facets included. */
export function fitGem(shape: Shape, facets: readonly FacetResult[], at: SlotSpot): GemFit {
  const box = cutBox(shape);
  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  const k = Math.min(at.d / Math.max(bw, bh), (CORNER * at.d) / 2 / box.reach);
  // the longer side first, and the other one from it, so that a square cut stays square
  const wide = (v: number) => Math.max(3, parity(v, Number.isInteger(at.x)));
  const high = (v: number) => Math.max(3, at.at === 'mid' ? parity(v, Number.isInteger(at.y)) : Math.round(v));
  const across = bw >= bh;
  const w0 = wide(bw * k);
  const h0 = high(bh * k);
  const w = across ? w0 : wide((bw * h0) / bh);
  const h = across ? high((bh * w0) / bw) : h0;
  const cuts = [...cleanCuts(shape), ...cutsOf(shape, facets).filter((c) => c.red)];
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let v = 0; v < SUB; v++)
        for (let u = 0; u < SUB; u++)
          if (insideCuts(cuts, box.x0 + ((x + (u + 0.5) / SUB) / w) * bw, box.y0 + ((y + (v + 0.5) / SUB) / h) * bh)) n++;
      if (n >= COVER * SUB * SUB) mask[y * w + x] = 1;
    }
  return { ...place(at, w, h), w, h, mask };
}

/** The round seat of a slot without a gem. */
export function emptySeat(at: SlotSpot): GemFit {
  const d = parity(at.d, Number.isInteger(at.x));
  const mask = new Uint8Array(d * d);
  for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) if (Math.hypot(x - (d - 1) / 2, y - (d - 1) / 2) <= d / 2) mask[y * d + x] = 1;
  return { ...place(at, d, d), w: d, h: d, mask };
}

function place(at: SlotSpot, w: number, h: number): { x: number; y: number } {
  const y = at.at === 'top' ? at.y : at.at === 'bottom' ? at.y - h + 1 : Math.round(at.y - (h - 1) / 2);
  return { x: Math.round(at.x - (w - 1) / 2), y };
}

export interface Claw {
  /** The last pixel of the gem under the prong. */
  x: number;
  y: number;
  /** Which way is out. */
  sx: -1 | 1;
  sy: -1 | 1;
}

/** Where the four prongs hold the gem: towards its corners, clockwise from the top left. */
export function clawsOn(g: GemFit): Claw[] {
  const cx = (g.w - 1) / 2;
  const cy = (g.h - 1) / 2;
  const len = Math.hypot(g.w, g.h);
  const claw = (sx: -1 | 1, sy: -1 | 1): Claw => {
    // walked on the left and looked up mirrored for the right, so that both sides round alike
    const across = (x: number) => (sx < 0 ? x : g.w - 1 - x);
    let best: [number, number] = [across(Math.floor(cx)), Math.floor(cy)];
    for (let q = 0; q <= len / 2; q += 0.25) {
      const x = across(Math.round(cx - (g.w / len) * q - 0.01));
      const y = Math.round(cy + (sy * g.h * q) / len + sy * 0.01);
      if (x >= 0 && y >= 0 && x < g.w && y < g.h && g.mask[y * g.w + x]) best = [x, y];
    }
    return { x: g.x + best[0], y: g.y + best[1], sx, sy };
  };
  return [claw(-1, -1), claw(1, -1), claw(1, 1), claw(-1, 1)];
}
