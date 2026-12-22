/**
 * Deterministic runtime drawings built from the shipped PNGs: the opening shell,
 * the rotating workpiece, the polishing surface and flawed gem icons. Every
 * function draws native art pixels; CSS scales them by whole numbers.
 */
import { applyFlaws, cutsOf, cutSide, cutSlack, finishedMask, finishedShapeMask, flawCut, targetCut, type Cut, type FacetGrade } from '../core/cut';
import { decodeCoverage } from '../core/polish';
import { buildShell } from '../core/shell';
import type { Shape, Species, Stone } from '../core/types';
import { GEM_CENTER, ICON_CENTER } from '../generated/masks';
import { palette, pixels, type RGB } from './assets';

const LIGHT = (() => {
  const l = Math.hypot(0.55, 0.65);
  return { x: -0.55 / l, y: -0.65 / l };
})();
const HAZE: RGB = [150, 146, 168];
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function put(out: ImageData, i: number, c: RGB, a = 255): void {
  out.data[i * 4] = c[0];
  out.data[i * 4 + 1] = c[1];
  out.data[i * 4 + 2] = c[2];
  out.data[i * 4 + 3] = a;
}

export function get(src: ImageData, i: number): RGB {
  return [src.data[i * 4]!, src.data[i * 4 + 1]!, src.data[i * 4 + 2]!];
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
}

export function scale(c: RGB, k: number): RGB {
  return [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)];
}

function same(a: RGB, b: RGB): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

/** items.dull_gem colour mix. */
function dull(c: RGB): RGB {
  const g = (c[0] + c[1] + c[2]) / 3;
  return [
    Math.round(c[0] * 0.35 + g * 0.4 + HAZE[0] * 0.25),
    Math.round(c[1] * 0.35 + g * 0.4 + HAZE[1] * 0.25),
    Math.round(c[2] * 0.35 + g * 0.4 + HAZE[2] * 0.25),
  ];
}

let scratch: HTMLCanvasElement | null = null;
/** Blit ImageData with normal alpha compositing (putImageData would overwrite). */
export function blit(ctx: CanvasRenderingContext2D, data: ImageData, x: number, y: number): void {
  if (!scratch) scratch = document.createElement('canvas');
  if (scratch.width !== data.width || scratch.height !== data.height) {
    scratch.width = data.width;
    scratch.height = data.height;
  }
  scratch.getContext('2d')!.putImageData(data, 0, 0);
  ctx.drawImage(scratch, x, y);
}

// ------------------------------------------------------------------ smash

export interface ShellDraw {
  data: ImageData;
  /** Native px of intact rock (for the "rock left" readout). */
  rock: number;
}

export function renderShell(stone: Stone, removedOverride?: ReadonlySet<number>, gemFlash = 0): ShellDraw {
  const layout = buildShell(stone.seed, stone.shell.variant);
  const removed = removedOverride ?? new Set(stone.shell.removed);
  const shell = pixels(`shell_${stone.shell.variant}`);
  const gem = pixels(`rough_${stone.species}`);
  const { w, h } = layout;
  const out = new ImageData(w, h);
  let rock = 0;
  const intact = (i: number) => {
    const p = layout.patch[i]!;
    return p >= 0 && !removed.has(p);
  };
  const opened = (i: number) => {
    const p = layout.patch[i]!;
    return p >= 0 && removed.has(p);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      if (intact(i)) {
        rock++;
        let c = get(shell, i);
        // broken edge: a dark lip where the rock meets an opened hole
        if (nb.some((n) => n >= 0 && opened(n))) c = scale(c, 0.5);
        put(out, i, c);
      } else if (gem.data[i * 4 + 3]! > 0) {
        let c = get(gem, i);
        if (nb.some((n) => n >= 0 && intact(n))) c = scale(c, 0.65); // shadow under the rim
        if (gemFlash > 0) c = mix(c, [255, 48, 64], 0.6 * gemFlash);
        put(out, i, c);
      }
    }
  return { data: out, rock };
}

export type Px = { x: number; y: number; c: RGB };

/** Colours of a patch's rock pixels and their positions, for flying chips. */
export function patchPixels(stone: Stone, patch: number): Px[] {
  const layout = buildShell(stone.seed, stone.shell.variant);
  const shell = pixels(`shell_${stone.shell.variant}`);
  const out: Px[] = [];
  for (let i = 0; i < layout.patch.length; i++)
    if (layout.patch[i] === patch) out.push({ x: i % layout.w, y: Math.floor(i / layout.w), c: get(shell, i) });
  return out;
}

// ------------------------------------------------------------------ cut

export interface WorkpieceOpts {
  species: Species;
  shape: Shape | null;
  facets: Stone['cut']['facets'];
  /** Rotation (radians) applied to the stone around its centre. */
  rotation: number;
  /** Edge whose upcoming cut region is highlighted. */
  nextEdge: number | null;
  /** Canvas size and where the 32x32 frame's origin sits in it. */
  w: number;
  h: number;
  ox: number;
  oy: number;
  /** 0..1 flash on the newest facet (green or red). */
  flash?: { edge: number; grade: FacetGrade; t: number } | null;
}

export function renderWorkpiece(o: WorkpieceOpts): ImageData {
  const rough = pixels(`rough_${o.species}`);
  const pal = palette(o.species);
  const cuts: Cut[] = o.shape ? cutsOf(o.shape, o.facets) : [];
  const next = o.shape && o.nextEdge !== null ? targetCut(o.shape, o.nextEdge) : null;
  const cx = o.ox + GEM_CENTER.x;
  const cy = o.oy + GEM_CENTER.y;
  const cos = Math.cos(o.rotation);
  const sin = Math.sin(o.rotation);
  const out = new ImageData(o.w, o.h);
  const mat = new Uint8Array(o.w * o.h); // 1 material, 2 inside rough but cut away
  // light on each cut face (a notch has two planes)
  const lit = cuts.map((c) =>
    [c, c.alt ?? c].map((p) => {
      const a = Math.atan2(p.ny, p.nx) + o.rotation;
      return Math.cos(a) * LIGHT.x + Math.sin(a) * LIGHT.y;
    }),
  );
  for (let y = 0; y < o.h; y++)
    for (let x = 0; x < o.w; x++) {
      const i = y * o.w + x;
      const dx = x - cx;
      const dy = y - cy;
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      const rx = Math.round(GEM_CENTER.x + lx);
      const ry = Math.round(GEM_CENTER.y + ly);
      if (rx < 0 || ry < 0 || rx >= rough.width || ry >= rough.height) continue;
      const ri = ry * rough.width + rx;
      if (rough.data[ri * 4 + 3]! === 0) continue;
      let minSlack = Infinity;
      let which = -1;
      for (let k = 0; k < cuts.length; k++) {
        const s = cutSlack(cuts[k]!, lx, ly);
        if (s < minSlack) {
          minSlack = s;
          which = k;
        }
      }
      if (minSlack < 0) {
        mat[i] = 2;
        continue;
      }
      mat[i] = 1;
      let c = get(rough, ri);
      if (which >= 0 && minSlack < 1.6) {
        const cut = cuts[which]!;
        const b = lit[which]![cutSide(cut, lx, ly)]!;
        let tone = 2 + Math.max(0, Math.min(3, Math.round(((b + 1) / 2) * 3)));
        if (cut.red) {
          tone = Math.max(1, tone - 1);
          if ((x + y) % 2 === 0) tone = 1;
        }
        c = pal[tone]!;
        if (o.flash && o.flash.t > 0 && cut.edge === o.flash.edge)
          c = mix(c, o.flash.grade === 'perfect' ? [126, 224, 138] : o.flash.grade === 'okay' ? [255, 168, 64] : [255, 80, 90], 0.7 * o.flash.t);
      }
      if (next && cutSlack(next, lx, ly) < 0) {
        // material the next cut will remove: hatched highlight
        c = (x + y) % 3 === 0 ? mix(c, [255, 246, 204], 0.65) : mix(c, [242, 193, 78], 0.25);
      }
      put(out, i, c);
    }
  // outline where a cut has exposed a new edge
  for (let y = 0; y < o.h; y++)
    for (let x = 0; x < o.w; x++) {
      const i = y * o.w + x;
      if (mat[i] !== 2) continue;
      const nb =
        (x > 0 && mat[i - 1] === 1) ||
        (x < o.w - 1 && mat[i + 1] === 1) ||
        (y > 0 && mat[i - o.w] === 1) ||
        (y < o.h - 1 && mat[i + o.w] === 1);
      if (nb) put(out, i, pal[0]!);
    }
  return out;
}

/** Finished art at workpiece size with red-facet flaws cut in. */
export function finishedArt(species: Species, shape: Shape, facets: Stone['cut']['facets']): ImageData {
  const base = pixels(`gemw_${shape}_${species}`);
  const fm = finishedMask(shape, facets);
  const pal = palette(species);
  const out = new ImageData(base.width, base.height);
  for (let i = 0; i < fm.length; i++) {
    if (fm[i] === 1) put(out, i, get(base, i));
    else if (fm[i] === 2) put(out, i, pal[0]!);
  }
  return out;
}

// ------------------------------------------------------------------ polish

export function renderPolish(stone: Stone, glint: number): ImageData {
  const shape = stone.cut.shape ?? 'octagon';
  const base = finishedArt(stone.species, shape, stone.cut.facets);
  const pal = palette(stone.species);
  const outline = pal[0]!;
  const cov = decodeCoverage(stone.polish.coverage);
  const passes = stone.polish.passes;
  const out = new ImageData(base.width, base.height);
  for (let i = 0; i < base.width * base.height; i++) {
    if (base.data[i * 4 + 3] === 0) continue;
    const c = get(base, i);
    if (same(c, outline)) {
      put(out, i, c);
      continue;
    }
    const x = i % base.width;
    const y = Math.floor(i / base.width);
    const level = Math.min(3, passes + (cov[i] ? 1 : 0));
    const d = dull(c);
    let col: RGB;
    if (level === 0) col = d;
    else if (level === 1) col = (x + 2 * y) % 4 === 0 || (x * 7 + y * 3) % 11 === 0 ? mix(c, d, 0.8) : mix(c, d, 0.4);
    else if (level === 2) col = BAYER[(y % 4) * 4 + (x % 4)]! < 3 ? mix(c, d, 0.35) : mix(c, d, 0.08);
    else col = c;
    put(out, i, col);
  }
  if (passes >= 3 && glint > 0) {
    // twinkling glints on the table and crown when fully polished
    const { rx, ry } = halfExtent(shape);
    const spots = [
      [GEM_CENTER.x - rx * 0.3, GEM_CENTER.y - ry * 0.3],
      [GEM_CENTER.x + rx * 0.45, GEM_CENTER.y - ry * 0.1],
      [GEM_CENTER.x - rx * 0.1, GEM_CENTER.y + ry * 0.45],
    ];
    spots.forEach(([sx, sy], k) => {
      const phase = (glint + k / 3) % 1;
      const r = phase < 0.5 ? 1 : 0;
      const px = Math.round(sx!);
      const py = Math.round(sy!);
      for (let d = -r; d <= r; d++)
        for (const [xx, yy] of [
          [px + d, py],
          [px, py + d],
        ] as const) {
          const j = yy * base.width + xx;
          if (out.data[j * 4 + 3]) put(out, j, pal[5]!);
        }
    });
  }
  return out;
}

const extents = new Map<Shape, { rx: number; ry: number }>();
/** Half width and height of a cut's finished body around the gem centre. */
function halfExtent(shape: Shape): { rx: number; ry: number } {
  const hit = extents.get(shape);
  if (hit) return hit;
  const m = finishedShapeMask(shape);
  let rx = 0;
  let ry = 0;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (m.data[y * m.w + x]) {
        rx = Math.max(rx, Math.abs(x - GEM_CENTER.x) - 1);
        ry = Math.max(ry, Math.abs(y - GEM_CENTER.y) - 1);
      }
  const e = { rx, ry };
  extents.set(shape, e);
  return e;
}

// ------------------------------------------------------------------ icons

const iconCache = new Map<string, ImageData>();

function flawedIcon(species: Species, shape: Shape, facets: Stone['cut']['facets']): ImageData {
  const reds = facets.filter((f) => !f.green);
  const key = `${species}:${shape}:${reds.map((f) => `${f.edge}/${f.step}/${f.tilt.toFixed(3)}`).join(',')}`;
  const hit = iconCache.get(key);
  if (hit) return hit;
  const base = pixels(`gem_${shape}_${species}`);
  const alpha = new Uint8Array(base.width * base.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = base.data[i * 4 + 3]! > 0 ? 1 : 0;
  const fm = applyFlaws(
    { w: base.width, h: base.height, data: alpha },
    reds.map((f) => flawCut(shape, f, true)),
    ICON_CENTER.x,
    ICON_CENTER.y,
  );
  const pal = palette(species);
  const out = new ImageData(base.width, base.height);
  for (let i = 0; i < fm.length; i++) {
    if (fm[i] === 1) put(out, i, get(base, i));
    else if (fm[i] === 2) put(out, i, pal[0]!);
  }
  iconCache.set(key, out);
  return out;
}

/** 32x32 canvas showing a stone as it is right now (never reveals a sealed species). */
export function stoneIcon(stone: Stone, cls = 'sprite'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  c.className = cls;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  if (stone.stage === 'sealed' || stone.stage === 'opening') {
    const sealed = pixels('geode_sealed');
    blit(ctx, sealed, 0, 0);
    if (stone.stage === 'opening') {
      // a cracked lip shows work has started (still no crystal visible)
      ctx.fillStyle = '#07050c';
      for (const [x, y] of [
        [15, 8], [16, 9], [16, 10], [15, 11], [16, 12], [17, 13], [17, 14], [14, 11], [13, 12], [18, 12], [19, 11],
      ] as const)
        ctx.fillRect(x, y, 1, 1);
    }
  } else if (stone.stage === 'rough' || stone.stage === 'cutting' || !stone.cut.shape) {
    blit(ctx, pixels(`rough_${stone.species}`), 0, 0);
  } else {
    blit(ctx, flawedIcon(stone.species, stone.cut.shape, stone.cut.facets), 0, 0);
  }
  return c;
}

export function shapePreview(species: Species, shape: Shape, cls = 'sprite'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  c.className = cls;
  const ctx = c.getContext('2d')!;
  blit(ctx, pixels(`gem_${shape}_${species}`), 0, 0);
  return c;
}
