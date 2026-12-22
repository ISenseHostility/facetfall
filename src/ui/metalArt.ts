/**
 * Runtime drawings for the forge, in native art pixels: ore with veins as rich as
 * its grade, gravel, sand and dust, heaps, and jewellery with the gems that are set
 * in it. Everything is a pure function of the lot or piece, so it looks the same
 * after a reload.
 */
import type { FacetGrade } from '../core/cut';
import { BOWL_MASK } from '../core/grind';
import { decodeCoverage } from '../core/polish';
import { hashUnit, mulberry32 } from '../core/rng';
import { buildOre, oreMask } from '../core/shell';
import { clawsOn, emptySeat, fitGem, type GemFit } from '../core/mount';
import { settingFactor, slotDone } from '../core/setting';
import { BALANCE } from '../core/balance';
import type { GemSlot, Item, Metal, OreLot, Piece, SettingStyle, Shape, Stone } from '../core/types';
import { HOST_PALETTES, ITEM_SLOTS, METAL_PALETTES, VEIN_PALETTES, type SlotSpot } from '../generated/metals';
import { BAYER, blit, finishedArt, get, mix, put, scale, type Px } from './art';
import { hexRgb, palette, pixelCanvas, pixels, type RGB } from './assets';

const ramps = (table: Record<string, string[]>) => {
  const out = new Map<string, RGB[]>();
  return (m: Metal): RGB[] => {
    let r = out.get(m);
    if (!r) out.set(m, (r = table[m]!.map(hexRgb)));
    return r;
  };
};
export const hostPal = ramps(HOST_PALETTES);
export const veinPal = ramps(VEIN_PALETTES);
export const metalPal = ramps(METAL_PALETTES);

const luma = (c: RGB): number => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

/** Share of metal in the material on a bench right now, for its colour. */
export function richness(lot: OreLot): number {
  const share = BALANCE.ore.gradeShare[lot.grade];
  return lot.stage === 'sifted' ? Math.min(0.75, share * 1.4) : lot.stage === 'concentrate' ? 0.85 : share;
}

// ------------------------------------------------------------------ rock

const veinCache = new Map<string, Uint8Array>();

/** Streaks of metal through the lump. The better the grade, the more of it. */
function veins(lot: OreLot): Uint8Array {
  const key = `${lot.seed}:${lot.crush.variant}:${lot.grade}`;
  const hit = veinCache.get(key);
  if (hit) return hit;
  const { w, h, data } = oreMask(lot.crush.variant);
  const out = new Uint8Array(w * h);
  const inside = (x: number, y: number) =>
    x > 0 && y > 0 && x < w - 1 && y < h - 1 && !!data[y * w + x] && !!data[y * w + x - 1] && !!data[y * w + x + 1] && !!data[(y - 1) * w + x] && !!data[(y + 1) * w + x];
  let room = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) room++;
  const rng = mulberry32(lot.seed ^ 0x7e1);
  let left = Math.round(room * BALANCE.ore.gradeShare[lot.grade] * 0.75);
  for (let tries = 0; left > 0 && tries < 400; tries++) {
    let x = Math.floor(rng() * w);
    let y = Math.floor(rng() * h);
    if (!inside(x, y)) continue;
    let a = rng() * Math.PI * 2;
    const len = 3 + Math.floor(rng() * 7);
    for (let k = 0; k < len && left > 0; k++) {
      const fat = k > 0 && k < len - 1 && rng() < 0.55 ? 1 : 0;
      for (const [px, py] of [[x, y], [x + fat, y], [x, y + fat]] as const) {
        const i = py * w + px;
        if (!inside(px, py) || out[i] || left <= 0) continue;
        out[i] = 1;
        left--;
      }
      a += (rng() - 0.5) * 1.3;
      x += Math.round(Math.cos(a));
      y += Math.round(Math.sin(a));
    }
  }
  if (veinCache.size > 60) veinCache.clear();
  veinCache.set(key, out);
  return out;
}

const rockCache = new Map<string, ImageData>();

/** The lump as it was bought. */
function rock(lot: OreLot): ImageData {
  const key = `${lot.metal}:${lot.seed}:${lot.crush.variant}:${lot.grade}`;
  const hit = rockCache.get(key);
  if (hit) return hit;
  const base = pixels(`ore_${lot.crush.variant}_${lot.metal}`);
  const vein = veins(lot);
  const pal = veinPal(lot.metal);
  const host = hostPal(lot.metal);
  const lo = luma(host[1]!);
  const hi = luma(host[6]!);
  const out = new ImageData(new Uint8ClampedArray(base.data), base.width, base.height);
  for (let i = 0; i < vein.length; i++) {
    if (!vein[i]) continue;
    // the metal follows the light on the rock around it
    const t = (luma(get(base, i)) - lo) / (hi - lo);
    const jitter = hashUnit(lot.seed, i, 5) < 0.25 ? 1 : 0;
    put(out, i, pal[Math.max(0, Math.min(3, Math.floor(t * 3.4) + jitter))]!);
  }
  if (rockCache.size > 60) rockCache.clear();
  rockCache.set(key, out);
  return out;
}

// ------------------------------------------------------------------ ground ore

/**
 * One pixel of broken ore. Level 0 is gravel, 1 grit, 2 sand, 3 dust. `share` of it
 * is metal.
 */
export function groundTexel(metal: Metal, seed: number, level: number, x: number, y: number, share: number): RGB {
  const host = hostPal(metal);
  const vein = veinPal(metal);
  if (level <= 1) {
    // pebbles: the nearest point of a jittered grid
    const g = level === 0 ? 4 : 2.5;
    const cx = Math.floor(x / g);
    const cy = Math.floor(y / g);
    let best = Infinity;
    let second = Infinity;
    let bx = 0;
    let by = 0;
    let id = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const gx = cx + i;
        const gy = cy + j;
        const px = (gx + 0.15 + hashUnit(seed, gx, gy, 1) * 0.7) * g;
        const py = (gy + 0.15 + hashUnit(seed, gx, gy, 2) * 0.7) * g;
        const d = Math.hypot(x - px, y - py);
        if (d < best) {
          second = best;
          best = d;
          bx = px;
          by = py;
          id = gx * 131 + gy;
        } else if (d < second) second = d;
      }
    if (second - best < (level === 0 ? 0.85 : 0.5)) return host[level === 0 ? 0 : 1]!;
    const light = (bx - x + (by - y)) / g; // towards the top left
    const tone = 3 + Math.round(light * 2.2 + (hashUnit(seed, id, 3) - 0.5) * 1.6);
    if (hashUnit(seed, id, 4) < share) return vein[Math.max(0, Math.min(3, tone - 2))]!;
    return host[Math.max(1, Math.min(6, tone))]!;
  }
  const n = hashUnit(seed, x, y, 6);
  const isMetal = hashUnit(seed, x, y, 7) < share * (level === 2 ? 1 : 0.8);
  if (level === 2) {
    const tone = 2 + Math.floor(n * 4);
    return isMetal ? vein[Math.min(3, tone - 2)]! : host[tone]!;
  }
  // dust: soft drifts with a fine shimmer of metal
  const drift = Math.sin((x + hashUnit(seed, 1) * 9) * 0.42) + Math.sin((y * 1.3 + x * 0.35 + hashUnit(seed, 2) * 9) * 0.55);
  const tone = 4 + drift * 0.55 + ((BAYER[(y % 4) * 4 + (x % 4)] ?? 0) / 16 - 0.5);
  return isMetal ? mix(vein[n < 0.5 ? 1 : 2]!, host[4]!, 0.25) : host[Math.max(2, Math.min(6, Math.round(tone)))]!;
}

/** The lump on the anvil. Areas that were hit lie there as gravel. */
export function renderOre(lot: OreLot): ImageData {
  const layout = buildOre(lot.seed, lot.crush.variant);
  const removed = new Set(lot.crush.removed);
  const src = rock(lot);
  const { w, h } = layout;
  const out = new ImageData(w, h);
  const share = BALANCE.ore.gradeShare[lot.grade];
  const state = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0;
    const p = layout.patch[y * w + x]!;
    return p < 0 ? 0 : removed.has(p) ? 2 : 1;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const st = state(x, y);
      if (st === 0) continue;
      const near = (k: number) => state(x - 1, y) === k || state(x + 1, y) === k || state(x, y - 1) === k || state(x, y + 1) === k;
      if (st === 1) put(out, i, near(2) ? scale(get(src, i), 0.5) : get(src, i));
      else if (near(0)) put(out, i, hostPal(lot.metal)[0]!);
      else {
        const c = groundTexel(lot.metal, lot.seed, 0, x, y, share);
        put(out, i, state(x, y - 1) === 1 || state(x - 1, y) === 1 ? scale(c, 0.6) : c);
      }
    }
  return out;
}

/** Colours of an area before it is hit, for the flying chips. */
export function orePatchPixels(lot: OreLot, patch: number): Px[] {
  const layout = buildOre(lot.seed, lot.crush.variant);
  const src = rock(lot);
  const out: Px[] = [];
  for (let i = 0; i < layout.patch.length; i++)
    if (layout.patch[i] === patch) out.push({ x: i % layout.w, y: Math.floor(i / layout.w), c: get(src, i) });
  return out;
}

/** What lies in the mortar: finer where the pestle has been in this pass. */
export function renderMortar(lot: OreLot): ImageData {
  const out = new ImageData(32, 32);
  const { passes } = BALANCE.grind;
  const done = lot.stage === 'gravel' ? lot.grind.passes : passes;
  const cov = decodeCoverage(lot.grind.coverage);
  const share = BALANCE.ore.gradeShare[lot.grade];
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const i = y * 32 + x;
      if (!BOWL_MASK[i]) continue;
      const level = Math.min(passes, done + (cov[i] ? 1 : 0));
      const c = groundTexel(lot.metal, lot.seed, level, x, y, share);
      // the wall of the bowl shades its upper left rim
      const r = Math.hypot(x - 15.5, y - 15.5);
      put(out, i, r > 13.2 && x + y < 30 ? scale(c, 0.6) : r > 14.4 ? scale(c, 0.8) : c);
    }
  return out;
}

/** Height of a heap `w` wide at column x, 0..1. */
const mound = (x: number, w: number): number => {
  const u = (x + 0.5) / w;
  return Math.max(0, Math.sin(u * Math.PI)) ** 0.75;
};

/**
 * A heap of broken ore, `w` pixels wide and up to `h` high, with its bottom row at
 * the bottom of the image.
 */
export function renderHeap(metal: Metal, seed: number, level: number, share: number, w: number, h: number): ImageData {
  const out = new ImageData(Math.max(1, w), Math.max(1, h));
  const host = hostPal(metal);
  const top = (x: number) => {
    const rough = level <= 1 ? (hashUnit(seed, x >> (1 - Math.min(1, level)), 9) - 0.5) * (level === 0 ? 2.5 : 1.4) : (hashUnit(seed, x, 9) - 0.5) * 0.7;
    return h - Math.max(0, Math.min(h, mound(x, w) * h + rough));
  };
  for (let x = 0; x < w; x++) {
    const t = Math.round(top(x));
    for (let y = t; y < h; y++) {
      const edge = y === t || x === 0 || x === w - 1 || y < Math.round(top(x - 1)) || y < Math.round(top(x + 1));
      let c = groundTexel(metal, seed, level, x, y, share);
      // lit from the left, darker towards the right and the ground
      if (x > w * 0.62) c = scale(c, 0.8);
      if (y === h - 1) c = scale(c, 0.7);
      put(out, y * w + x, edge ? host[0]! : c);
    }
  }
  return out;
}

const STAGE_LEVEL = { raw: 0, gravel: 0, dust: 2, sifted: 3, concentrate: 3 } as const;

/** Where a lot is, as a 32x32 icon: a lump, or a heap that gets finer. */
export function lotIcon(lot: OreLot, cls = 'sprite'): HTMLCanvasElement {
  const c = pixelCanvas(32, 32, cls);
  const ctx = c.getContext('2d')!;
  if (lot.stage === 'raw') blit(ctx, renderOre(lot), 0, 0);
  else {
    const h = lot.stage === 'gravel' ? 17 : lot.stage === 'dust' ? 14 : lot.stage === 'sifted' ? 12 : 10;
    const w = lot.stage === 'concentrate' ? 22 : 28;
    blit(ctx, renderHeap(lot.metal, lot.seed, STAGE_LEVEL[lot.stage], richness(lot), w, h), (32 - w) >> 1, 27 - h);
  }
  return c;
}

// ------------------------------------------------------------------ jewellery

const smallGems = new Map<string, { fit: GemFit; art: ImageData }>();

/** A finished gem as it sits in a slot: its own outline, flaws included, in its own colours. */
function smallGem(gem: Stone, shape: Shape, at: SlotSpot): { fit: GemFit; art: ImageData } {
  const key = `${gem.species}:${shape}:${at.x}:${at.y}:${at.d}:${gem.cut.facets.map((f) => (f.green ? '' : `${f.edge}/${f.step}/${f.tilt.toFixed(3)}`)).join(',')}`;
  const hit = smallGems.get(key);
  if (hit) return hit;
  const fit = fitGem(shape, gem.cut.facets, at);
  const src = pixels(`gem_${shape}_${gem.species}`);
  const pal = palette(gem.species);
  let x0 = 32;
  let y0 = 32;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < 1024; i++)
    if (src.data[i * 4 + 3]) {
      x0 = Math.min(x0, i % 32);
      x1 = Math.max(x1, i % 32);
      y0 = Math.min(y0, i >> 5);
      y1 = Math.max(y1, i >> 5);
    }
  // the icon has a dark outline of one pixel, which is not part of the stone
  const kx = (x1 - x0 - 1) / fit.w;
  const ky = (y1 - y0 - 1) / fit.h;
  const dark = pal[0]!;
  const art = new ImageData(fit.w, fit.h);
  for (let y = 0; y < fit.h; y++)
    for (let x = 0; x < fit.w; x++) {
      if (!fit.mask[y * fit.w + x]) continue;
      let n = 0;
      const sum = [0, 0, 0];
      for (let v = 0.125; v < 1; v += 0.25)
        for (let u = 0.125; u < 1; u += 0.25) {
          const i = Math.floor(y0 + 1 + (y + v) * ky) * 32 + Math.floor(x0 + 1 + (x + u) * kx);
          const c = get(src, i);
          if (!src.data[i * 4 + 3] || (c[0] === dark[0] && c[1] === dark[1] && c[2] === dark[2])) continue;
          n++;
          for (let ch = 0; ch < 3; ch++) sum[ch]! += c[ch]!;
        }
      // back to the gem's own tones, so small gems stay crisp
      let best = pal[1]!;
      let bd = Infinity;
      if (n)
        for (const p of pal.slice(1)) {
          const dd = (p[0] - sum[0]! / n) ** 2 + (p[1] - sum[1]! / n) ** 2 + (p[2] - sum[2]! / n) ** 2;
          if (dd < bd) {
            bd = dd;
            best = p;
          }
        }
      put(art, y * fit.w + x, best);
    }
  if (smallGems.size > 200) smallGems.clear();
  const made = { fit, art };
  smallGems.set(key, made);
  return made;
}

type GemOf = (slot: GemSlot) => Stone | null;

/** The metal around a gem and the gem itself, over the casting in `out` (32x32). `cast` is the bare casting. */
function drawMount(out: ImageData, cast: ImageData, pal: RGB[], at: SlotSpot, slot: GemSlot | undefined, gem: Stone | null): void {
  const set = slot && gem?.cut.shape ? smallGem(gem, gem.cut.shape, at) : null;
  const g = set?.fit ?? emptySeat(at);
  const claws = set && slot!.style === 'prong';
  const rim = claws ? 0 : at.rim;
  const dot = (x: number, y: number, c: RGB) => {
    if (x >= 0 && y >= 0 && x < 32 && y < 32) put(out, y * 32 + x, c);
  };
  // 0 is the gem, 1..rim the metal around it, rim + 1 the dark outline
  const reach = rim + 1;
  const far = new Map<number, number>();
  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w; x++) {
      if (!g.mask[y * g.w + x]) continue;
      for (let v = -reach; v <= reach; v++)
        for (let u = -reach; u <= reach; u++) {
          const d = Math.ceil(Math.hypot(u, v) - 0.45);
          if (d > reach) continue;
          const k = (g.y + y + v + 8) * 64 + g.x + x + u + 8;
          if (d < (far.get(k) ?? 99)) far.set(k, d);
        }
    }
  const cx = g.x + (g.w - 1) / 2;
  const cy = g.y + (g.h - 1) / 2;
  const at2 = (k: number): [number, number] => [(k % 64) - 8, Math.floor(k / 64) - 8];
  if (at.at === 'top') {
    // the link the gem hangs from, down to where its outline starts
    for (let y = at.y - rim - 1; y < g.y + g.h; y++) {
      const mid = [Math.floor(at.x), Math.ceil(at.x)];
      if (mid.some((x) => (far.get((y + 8) * 64 + x + 8) ?? 99) <= rim)) break;
      for (const x of [mid[0]! - 1, mid[1]! + 1]) if (!out.data[(y * 32 + x) * 4 + 3]) dot(x, y, pal[0]!);
      mid.forEach((x, i) => far.delete((y + 8) * 64 + x + 8) && dot(x, y, pal[i ? 2 : 4]!));
    }
  }
  for (const [k, d] of far) {
    const [x, y] = at2(k);
    if (d === reach) dot(x, y, pal[0]!);
    else if (d > 0) dot(x, y, pal[x - cx + (y - cy) < 0 ? (d === 1 && rim > 1 ? 3 : 4) : d === 1 && rim > 1 ? 1 : 2]!);
    else if (set) dot(x, y, get(set.art, (y - g.y) * g.w + x - g.x));
    else {
      // an empty seat: the light reaches its far wall, so it reads as hollow
      const q = (o: number) => Math.hypot(x - cx + g.w * o, y - cy + g.w * o) / g.w;
      dot(x, y, pal[g.w >= 9 && q(0.22) > 0.6 ? 2 : q(0.16) > 0.44 ? 1 : 0]!);
    }
  }
  if (!claws) return;
  const onGem = (x: number, y: number) => x >= g.x && y >= g.y && x < g.x + g.w && y < g.y + g.h && !!g.mask[(y - g.y) * g.w + x - g.x];
  const metal = new Map<number, RGB>();
  const bend = (x: number, y: number, tone: number) => metal.set(y * 32 + x, pal[tone]!);
  // the bigger the gem, the sturdier the claw: a line, a block, a block that reaches over the stone
  const size = at.d >= 14 ? 2 : at.d >= 10 ? 1 : 0;
  const all = clawsOn(g);
  all.slice(0, slot!.bars.length).forEach((c, n) => {
    const ox = c.x + c.sx;
    const oy = c.y + c.sy;
    if (at.at === 'bottom' && c.sy > 0) {
      // its foot stands on the band, if that is right below
      let y = oy;
      while (y < oy + 4 && !cast.data[(y * 32 + ox) * 4 + 3]) y++;
      if (y < oy + 4) while (--y > oy) bend(ox, y, 3);
    }
    bend(ox, oy, c.sx + c.sy > 0 ? 3 : 4);
    if (size > 0) {
      bend(ox, c.y, 4);
      bend(c.x, oy, 4);
    }
    // near the point of a drop there is no room to reach over
    if (size > 1 && Math.abs(c.x - all[n ^ 1]!.x) > 6) bend(c.x - c.sx, c.y - c.sy, 5);
    bend(c.x, c.y, 5);
  });
  // a dark line around the claws, and their shadow on the gem
  for (const k of metal.keys())
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = (k % 32) + u;
      const y = (k >> 5) + v;
      if (x < 0 || y < 0 || x > 31 || y > 31 || metal.has(y * 32 + x)) continue;
      if (!onGem(x, y)) dot(x, y, pal[0]!);
      else if (size > 1) dot(x, y, scale(get(set.art, (y - g.y) * g.w + x - g.x), 0.6));
    }
  for (const [k, c] of metal) put(out, k, c);
}

/** A piece with its gems in place, in its 32x32 frame at (0, 0). */
export function drawPiece(ctx: CanvasRenderingContext2D, piece: Pick<Piece, 'metal' | 'item' | 'slots'>, gemIn: GemOf): void {
  const cast = pixels(`cast_${piece.item}_${piece.metal}`);
  const out = new ImageData(new Uint8ClampedArray(cast.data), cast.width, cast.height);
  const spots = ITEM_SLOTS[piece.item]!;
  // the middle gem goes in last: it is the big one, and lies over its neighbours
  for (let n = spots.length - 1; n >= 0; n--) {
    const slot = piece.slots[n];
    drawMount(out, cast, metalPal(piece.metal), spots[n]!, slot, slot ? gemIn(slot) : null);
  }
  blit(ctx, out, 0, 0);
}

export function pieceIcon(piece: Pick<Piece, 'metal' | 'item' | 'slots'>, gemIn: GemOf, cls = 'sprite'): HTMLCanvasElement {
  const c = pixelCanvas(32, 32, cls);
  drawPiece(c.getContext('2d')!, piece, gemIn);
  return c;
}

/** An item as it would come out of the mould, or an ingot. */
export function castIcon(metal: Metal, what: Item | 'ingot', cls = 'sprite'): HTMLCanvasElement {
  const c = pixelCanvas(32, 32, cls);
  if (what === 'ingot') blit(c.getContext('2d')!, pixels(`cast_ingot_${metal}`), 0, 0);
  else drawPiece(c.getContext('2d')!, { metal, item: what, slots: [] }, () => null);
  return c;
}

// ------------------------------------------------------------------ setting

/** Size of the setting close-up and where the gem's 32x32 frame sits in it. */
export const SEAT = 48;
const SEAT_OX = 8;

/** Where the four prongs stand, clockwise from the top left: towards the corners of the gem, as on the finished piece. */
const CLAWS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

export interface SeatOpts {
  metal: Metal;
  gem: Stone | null;
  style: SettingStyle | null;
  bars: readonly FacetGrade[];
  /** The bar being worked on lights up. */
  active: number | null;
}

/** Width of a flush rim around the gem. */
const RIM = 8;

/** Middle and size of the gem in the close-up. */
function bounds(inGem: (x: number, y: number) => boolean): [number, number, number, number] {
  let [x0, y0, x1, y1] = [SEAT, SEAT, 0, 0];
  for (let y = 0; y < SEAT; y++)
    for (let x = 0; x < SEAT; x++) {
      if (!inGem(x, y)) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  return [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + 1, y1 - y0 + 1];
}

/** One gem slot up close: the seat, the gem, and its prongs or rim. */
export function renderSeat(o: SeatOpts): ImageData {
  const out = new ImageData(SEAT, SEAT);
  const pal = metalPal(o.metal);
  const c0 = SEAT / 2 - 0.5;
  const gem = o.gem?.cut.shape ? finishedArt(o.gem.species, o.gem.cut.shape, o.gem.cut.facets) : null;
  const inGem = (x: number, y: number): boolean => {
    const gx = x - SEAT_OX;
    const gy = y - SEAT_OX;
    if (!gem) return Math.hypot(x - c0, y - c0) < 12;
    return gx >= 0 && gy >= 0 && gx < 32 && gy < 32 && gem.data[(gy * 32 + gx) * 4 + 3]! > 0;
  };
  // straight distance from every pixel to the gem, in whole pixels, so the metal follows its outline
  const far = new Uint8Array(SEAT * SEAT).fill(99);
  for (let y = 0; y < SEAT; y++)
    for (let x = 0; x < SEAT; x++) {
      if (!inGem(x, y)) continue;
      for (let v = -RIM; v <= RIM; v++)
        for (let u = -RIM; u <= RIM; u++) {
          const d = Math.ceil(Math.hypot(u, v) - 0.35);
          const j = (y + v) * SEAT + x + u;
          if (x + u < 0 || y + v < 0 || x + u >= SEAT || y + v >= SEAT || d > RIM) continue;
          if (d < far[j]!) far[j] = d;
        }
    }
  const flush = o.style === 'flush';
  const rim = flush ? RIM : 4;
  const set = flush ? o.bars[0] : undefined;
  for (let y = 0; y < SEAT; y++)
    for (let x = 0; x < SEAT; x++) {
      const i = y * SEAT + x;
      const d = far[i]!;
      if (d === 0) {
        const g = (y - SEAT_OX) * 32 + (x - SEAT_OX);
        if (gem) put(out, i, get(gem, g));
        else put(out, i, Math.hypot(x - c0, y - c0) > 10.6 ? pal[1]! : pal[0]!); // the empty seat
        continue;
      }
      if (d > rim || Math.hypot(x - c0, y - c0) > SEAT / 2) continue;
      const lit = (c0 - x + (c0 - y)) / SEAT; // light from the top left
      let tone = 3 + Math.round(lit * 3);
      if (d === rim) tone = 0;
      else if (flush) {
        // the metal comes right up to the gem once it is pushed over
        if (d <= 2 && !set) tone = 0;
        else if (d === 1) tone = set === 'perfect' ? 5 : 4;
        else if (d === 3 && set) tone = Math.max(1, tone - 1);
      } else if (d === 1) tone = Math.max(1, tone - 2);
      let col = pal[Math.max(0, Math.min(5, tone))]!;
      if (flush && set && set !== 'perfect' && d <= 4 && d > 0) {
        // hammer marks where it went wrong
        const dent = hashUnit(x >> 1, y >> 1, 77) < (set === 'rough' ? 0.34 : 0.12);
        if (dent) col = pal[set === 'rough' ? 0 : 1]!;
      }
      if (flush && !set && o.active === 0 && d === 2) col = [242, 193, 78];
      put(out, i, col);
    }
  if (o.style === 'prong') {
    const [bx, by, bw, bh] = bounds(inGem);
    CLAWS.forEach(([sx, sy], k) => {
      const grade = o.bars[k];
      const ex = (sx * bw) / Math.hypot(bw, bh);
      const ey = (sy * bh) / Math.hypot(bw, bh);
      // walk outwards until the gem ends: that is where the claw stands
      let r = 4;
      while (r < 22 && inGem(Math.round(bx + ex * r), Math.round(by + ey * r))) r++;
      const lean = grade === 'rough' ? 0.24 : grade === 'okay' ? 0.08 : 0;
      const from = grade ? r - 3 : r + 0.5;
      const to = r + 4;
      const px: [number, number, number][] = [];
      for (let q = from; q <= to; q += 0.5) {
        const bend = lean * (to - q);
        for (let s = -1; s <= 1; s += 0.5) px.push([Math.round(bx + ex * q - ey * (s + bend)), Math.round(by + ey * q + ex * (s + bend)), q]);
      }
      const on = new Set(px.map(([x, y]) => y * SEAT + x));
      for (const i of on)
        for (const j of [i - 1, i + 1, i - SEAT, i + SEAT]) if (!on.has(j) && j >= 0 && j < far.length) put(out, j, pal[0]!);
      for (const [x, y, q] of px) {
        const j = y * SEAT + x;
        if (j < 0 || j >= far.length) continue;
        put(out, j, o.active === k && !grade ? [242, 193, 78] : q < from + 1.6 ? pal[5]! : pal[4]!);
      }
    });
  }
  return out;
}

/** "+18%" for a finished slot, "" for one without a gem. */
export function settingText(slot: GemSlot): string {
  if (!slotDone(slot)) return '';
  const p = Math.round((settingFactor(slot) - 1) * 100);
  return `${p >= 0 ? '+' : '−'}${Math.abs(p)}%`;
}
