import { BALANCE } from './balance';
import { decodeMask, type Mask } from './masks';
import { hashUnit } from './rng';
import { CUT_GEOMETRY, GEMW, GEM_CENTER, type CutGeometry } from '../generated/masks';
import type { FacetResult, Shape } from './types';

export interface ShapeInfo {
  label: string;
  facets: number;
  /** Smallest facet distance from the centre at workpiece and icon size (native px). */
  rinWork: number;
  rinIcon: number;
  blurb: string;
}

const TEXT: Record<Shape, { label: string; blurb: string }> = {
  round: { label: 'Round brilliant', blurb: 'Round and full of sparkle.' },
  oval: { label: 'Oval', blurb: 'A stretched round brilliant.' },
  princess: { label: 'Princess', blurb: 'Square, with a brilliant crown.' },
  cushion: { label: 'Cushion', blurb: 'Square with soft, rounded corners.' },
  radiant: { label: 'Radiant', blurb: 'Trimmed corners, brilliant crown.' },
  step: { label: 'Emerald cut', blurb: 'Long steps and trimmed corners.' },
  asscher: { label: 'Asscher', blurb: 'Square steps, wide trimmed corners.' },
  baguette: { label: 'Baguette', blurb: 'A slim bar of long steps.' },
  pear: { label: 'Pear', blurb: 'A teardrop: round below, a point above.' },
  heart: { label: 'Heart', blurb: 'Two lobes, a point and a notch.' },
  cabochon: { label: 'Cabochon', blurb: 'A smooth polished dome.' },
  marquise: { label: 'Marquise', blurb: 'A boat shape, pointed at both ends.' },
  trillion: { label: 'Trillion', blurb: 'A triangle with gently curved sides.' },
  rose: { label: 'Rose', blurb: 'A dome of triangles, with no flat top.' },
  briolette: { label: 'Briolette', blurb: 'A slim drop, faceted all the way round.' },
  portuguese: { label: 'Portuguese', blurb: 'Rows upon rows of tiny facets.' },
  oldmine: { label: 'Old mine', blurb: 'An antique cushion with a small table.' },
  square: { label: 'Square', blurb: 'A plain square of steps.' },
  hexagon: { label: 'Hexagon', blurb: 'A six-sided crown.' },
  octagon: { label: 'Octagon', blurb: 'The classic eight-sided cut.' },
};

function geo(shape: Shape): CutGeometry {
  return CUT_GEOMETRY[shape]!;
}

export const SHAPE_INFO = Object.fromEntries(
  (Object.keys(TEXT) as Shape[]).map((sh) => {
    const g = geo(sh);
    const info: ShapeInfo = {
      ...TEXT[sh],
      facets: g.regular || g.facets.length,
      rinWork: g.rinWork,
      rinIcon: g.rinIcon,
    };
    return [sh, info];
  }),
) as Record<Shape, ShapeInfo>;

export const CENTER = GEM_CENTER;

/**
 * Facets are cut in order around the stone, starting at the top. For the regular
 * cuts edge i's outward normal points at -90deg + i * 360/N (image coordinates,
 * y down); every other cut lists its own normals. The heart's notch counts as
 * pointing straight up.
 */
export function edgeAngle(shape: Shape, edge: number): number {
  const g = geo(shape);
  if (g.regular) return -Math.PI / 2 + (edge * 2 * Math.PI) / g.regular;
  const f = g.facets[edge];
  return f ? f[0] : -Math.PI / 2;
}

/** Distance of facet `edge` from the centre (native px); for the notch, the depth of its point. */
export function edgeDistance(shape: Shape, edge: number, icon = false): number {
  const g = geo(shape);
  if (g.regular) return icon ? g.rinIcon : g.rinWork;
  const f = g.facets[edge];
  const d = f ? f[1] : g.notch!.apex;
  return icon ? d * g.iconScale : d;
}

/** Rotation that brings edge `edge` up under the fixed cutting guide. */
export function rotationFor(shape: Shape, edge: number): number {
  return -Math.PI / 2 - edgeAngle(shape, edge);
}

/** A timing bar: how fast the marker sweeps, and the zone it has to be released in. */
export interface BarSpec {
  sweepMs: number;
  steps: number;
  zoneSteps: number;
  okaySteps: number;
  zoneMinStart: number;
}

/** Quantized marker step while a hold lasts `elapsedMs`. Same value draws and scores. */
export function sweepStep(elapsedMs: number, spec: Pick<BarSpec, 'sweepMs' | 'steps'>): number {
  const { sweepMs, steps } = spec;
  const t = Math.max(0, elapsedMs);
  const u = (t / sweepMs) % 2;
  const pos = u <= 1 ? u : 2 - u;
  return Math.max(0, Math.min(steps - 1, Math.floor(pos * steps)));
}

export function markerStep(elapsedMs: number): number {
  return sweepStep(elapsedMs, BALANCE.cut);
}

/** Steps start..perfectStart-1 are orange (okay), perfectStart..end green (perfect). */
export interface Zone {
  start: number;
  perfectStart: number;
  end: number;
}

export type FacetGrade = 'perfect' | 'okay' | 'rough';

/** The scoring zone of a bar, somewhere along it. Never includes step 0. */
export function zoneIn(spec: BarSpec, ...hash: number[]): Zone {
  const { steps, zoneSteps, okaySteps, zoneMinStart } = spec;
  const span = steps - zoneSteps - zoneMinStart + 1;
  const start = zoneMinStart + Math.floor(hashUnit(...hash) * span);
  return { start, perfectStart: start + okaySteps, end: start + zoneSteps - 1 };
}

/** The same bar with a wider green, for whoever has the tool for it. */
export function widen(spec: BarSpec, extra: number): BarSpec {
  return extra ? { ...spec, zoneSteps: spec.zoneSteps + extra } : spec;
}

/** Scoring zone for facet number `facetNo` (0-based) of a stone. */
export function facetZone(seed: number, facetNo: number, extra = 0): Zone {
  return zoneIn(widen(BALANCE.cut, extra), seed, facetNo, 0xc07);
}

export function stepGrade(step: number, zone: Zone): FacetGrade {
  if (step < zone.start || step > zone.end) return 'rough';
  return step < zone.perfectStart ? 'okay' : 'perfect';
}

export function facetGrade(f: FacetResult): FacetGrade {
  return !f.green ? 'rough' : f.okay ? 'okay' : 'perfect';
}

/** Points a facet of this grade costs. */
export function facetPenalty(grade: FacetGrade): number {
  return grade === 'rough' ? BALANCE.cut.redPenalty : grade === 'okay' ? BALANCE.cut.okayPenalty : 0;
}

export function facetOutcome(edge: number, step: number, zone: Zone): FacetResult {
  const grade = stepGrade(step, zone);
  if (grade !== 'rough') {
    return { edge, step, zoneStart: zone.start, zoneEnd: zone.end, green: true, okay: grade === 'okay', tilt: 0, depth: 0 };
  }
  const before = step < zone.start;
  const miss = before ? zone.start - step : step - zone.end;
  const m = Math.min(10, miss);
  const tilt = ((before ? -1 : 1) * (4 + m * 0.6) * Math.PI) / 180;
  const depth = 0.6 + m * 0.08;
  return { edge, step, zoneStart: zone.start, zoneEnd: zone.end, green: false, okay: false, tilt, depth };
}

/** A straight line. Material is kept where (q - c) . n <= d (+ jag along a rough red edge). */
export interface Plane {
  nx: number;
  ny: number;
  tx: number;
  ty: number;
  d: number;
}

/**
 * One facet's cut: a plane, or for a notch two planes (material is kept when it is
 * inside either, so only the V between them is removed).
 */
export interface Cut extends Plane {
  red: boolean;
  edge: number;
  step: number;
  alt?: Plane;
}

function plane(a: number, d: number): Plane {
  return { nx: Math.cos(a), ny: Math.sin(a), tx: -Math.sin(a), ty: Math.cos(a), d };
}

function makeCut(shape: Shape, edge: number, icon: boolean, tilt: number, depth: number, red: boolean, step: number): Cut {
  const g = geo(shape);
  const scale = icon ? (g.regular ? g.rinIcon / g.rinWork : g.iconScale) : 1;
  const notch = !g.regular && !g.facets[edge] ? g.notch : null;
  if (notch) {
    const [aa, da] = notch.a;
    const [ab, db] = notch.b;
    return {
      ...plane(aa + tilt, da * scale - depth * scale),
      alt: plane(ab + tilt, db * scale - depth * scale),
      red,
      edge,
      step,
    };
  }
  const d = edgeDistance(shape, edge, icon);
  return { ...plane(edgeAngle(shape, edge) + tilt, red ? d - depth * scale : d), red, edge, step };
}

/** The cut a clean facet makes. `icon` gives it at icon size (centred on ICON_CENTER). */
export function targetCut(shape: Shape, edge: number, icon = false): Cut {
  return makeCut(shape, edge, icon, 0, 0, false, -1);
}

/** The extra, tilted, too-deep cut a red release leaves behind. */
export function flawCut(shape: Shape, f: FacetResult, icon = false): Cut {
  return makeCut(shape, f.edge, icon, f.tilt, f.depth, true, f.step);
}

/** All cuts committed so far (target cut for every facet, plus a flaw cut for each red one). */
export function cutsOf(shape: Shape, facets: readonly FacetResult[], icon = false): Cut[] {
  const out: Cut[] = [];
  for (const f of facets) {
    out.push(targetCut(shape, f.edge, icon));
    if (!f.green) out.push(flawCut(shape, f, icon));
  }
  return out;
}

function planeSlack(p: Plane, red: boolean, edge: number, step: number, salt: number, dx: number, dy: number): number {
  let jag = 0;
  if (red) {
    const t = Math.round(dx * p.tx + dy * p.ty);
    jag = (hashUnit(edge, step, t, salt) - 0.5) * 0.8;
  }
  return p.d + jag - (dx * p.nx + dy * p.ny);
}

/** Signed slack of point (dx, dy) relative to the centre: >= 0 means material is kept. */
export function cutSlack(c: Cut, dx: number, dy: number): number {
  const s = planeSlack(c, c.red, c.edge, c.step, 0x7a9, dx, dy);
  if (!c.alt) return s;
  return Math.max(s, planeSlack(c.alt, c.red, c.edge, c.step, 0x7b3, dx, dy));
}

/** For a notch: which of its two planes a kept point sits against (0 main, 1 alt). */
export function cutSide(c: Cut, dx: number, dy: number): 0 | 1 {
  if (!c.alt) return 0;
  return planeSlack(c, c.red, c.edge, c.step, 0x7a9, dx, dy) >= planeSlack(c.alt, c.red, c.edge, c.step, 0x7b3, dx, dy)
    ? 0
    : 1;
}

export function insideCuts(cuts: readonly Cut[], dx: number, dy: number): boolean {
  for (const c of cuts) if (cutSlack(c, dx, dy) < 0) return false;
  return true;
}

export function finishedShapeMask(shape: Shape): Mask {
  return decodeMask(GEMW[shape]!);
}

/**
 * Finished gem silhouette at workpiece size: 0 empty, 1 body, 2 outline created by
 * a red facet. Polishing hit tests and the finished art both use this.
 */
export function finishedMask(shape: Shape, facets: readonly FacetResult[]): Uint8Array {
  const base = finishedShapeMask(shape);
  const flaws = facets.filter((f) => !f.green).map((f) => flawCut(shape, f));
  return applyFlaws(base, flaws, CENTER.x, CENTER.y);
}

export function applyFlaws(base: Mask, flaws: readonly Cut[], cx: number, cy: number): Uint8Array {
  const { w, h } = base;
  const keep = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (base.data[i] && insideCuts(flaws, x - cx, y - cy)) keep[i] = 1;
    }
  const out = keep.slice();
  if (flaws.length === 0) return out;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!base.data[i] || keep[i]) continue;
      const nb =
        (x > 0 && keep[i - 1]) || (x < w - 1 && keep[i + 1]) || (y > 0 && keep[i - w]) || (y < h - 1 && keep[i + w]);
      if (nb) out[i] = 2;
    }
  return out;
}

/** Width of the finished silhouette in native px (the polishing distance unit). */
export function gemWidthPx(shape: Shape): number {
  const m = finishedShapeMask(shape);
  let x0 = m.w;
  let x1 = -1;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (m.data[y * m.w + x]) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
      }
  return x1 - x0 + 1;
}
