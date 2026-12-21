import { BALANCE } from './balance';
import { decodeMask, type Mask } from './masks';
import { hashUnit } from './rng';
import { GEMW, GEM_CENTER, SHAPE_GEOMETRY } from '../generated/masks';
import type { FacetResult, Shape } from './types';

export interface ShapeInfo {
  label: string;
  facets: number;
  /** Inradius of the finished outline at workpiece and icon size (native px). */
  rinWork: number;
  rinIcon: number;
  blurb: string;
}

export const SHAPE_INFO: Record<Shape, ShapeInfo> = {
  square: {
    label: 'Square',
    facets: SHAPE_GEOMETRY.square.n,
    rinWork: SHAPE_GEOMETRY.square.rinWork,
    rinIcon: SHAPE_GEOMETRY.square.rinIcon,
    blurb: 'Step cut. 4 facets.',
  },
  hexagon: {
    label: 'Hexagon',
    facets: SHAPE_GEOMETRY.hexagon.n,
    rinWork: SHAPE_GEOMETRY.hexagon.rinWork,
    rinIcon: SHAPE_GEOMETRY.hexagon.rinIcon,
    blurb: 'Six-sided crown. 6 facets.',
  },
  octagon: {
    label: 'Octagon',
    facets: SHAPE_GEOMETRY.octagon.n,
    rinWork: SHAPE_GEOMETRY.octagon.rinWork,
    rinIcon: SHAPE_GEOMETRY.octagon.rinIcon,
    blurb: 'Classic eight-sided. 8 facets.',
  },
};

export const CENTER = GEM_CENTER;

/**
 * Facets are cut in order around the stone. Edge i's outward normal points at
 * -90deg + i * 360/N (image coordinates, y down), so facet 1 is the top edge.
 */
export function edgeAngle(shape: Shape, edge: number): number {
  const n = SHAPE_INFO[shape].facets;
  return -Math.PI / 2 + (edge * 2 * Math.PI) / n;
}

/** Rotation that brings edge `edge` up under the fixed cutting guide. */
export function rotationFor(shape: Shape, edge: number): number {
  return -Math.PI / 2 - edgeAngle(shape, edge);
}

/** Quantized marker step while a hold lasts `elapsedMs`. Same value draws and scores. */
export function markerStep(elapsedMs: number): number {
  const { sweepMs, steps } = BALANCE.cut;
  const t = Math.max(0, elapsedMs);
  const u = (t / sweepMs) % 2;
  const pos = u <= 1 ? u : 2 - u;
  return Math.max(0, Math.min(steps - 1, Math.floor(pos * steps)));
}

export interface Zone {
  start: number;
  end: number;
}

/** Green interval for facet number `facetNo` (0-based) of a stone. Never includes step 0. */
export function greenZone(seed: number, facetNo: number): Zone {
  const { steps, greenSteps, greenMinStart } = BALANCE.cut;
  const span = steps - greenSteps - greenMinStart + 1;
  const start = greenMinStart + Math.floor(hashUnit(seed, facetNo, 0xc07) * span);
  return { start, end: start + greenSteps - 1 };
}

export function isGreen(step: number, zone: Zone): boolean {
  return step >= zone.start && step <= zone.end;
}

export function facetOutcome(edge: number, step: number, zone: Zone): FacetResult {
  if (isGreen(step, zone)) {
    return { edge, step, zoneStart: zone.start, zoneEnd: zone.end, green: true, tilt: 0, depth: 0 };
  }
  const before = step < zone.start;
  const miss = before ? zone.start - step : step - zone.end;
  const m = Math.min(10, miss);
  const tilt = ((before ? -1 : 1) * (4 + m * 0.6) * Math.PI) / 180;
  const depth = 0.6 + m * 0.08;
  return { edge, step, zoneStart: zone.start, zoneEnd: zone.end, green: false, tilt, depth };
}

/** A straight cut: keep points with (q - c) . n <= d (+ jag along a rough red edge). */
export interface Cut {
  nx: number;
  ny: number;
  tx: number;
  ty: number;
  d: number;
  red: boolean;
  edge: number;
  step: number;
}

export function targetCut(shape: Shape, edge: number, rin = SHAPE_INFO[shape].rinWork): Cut {
  const a = edgeAngle(shape, edge);
  return { nx: Math.cos(a), ny: Math.sin(a), tx: -Math.sin(a), ty: Math.cos(a), d: rin, red: false, edge, step: -1 };
}

/** The extra, tilted, too-deep cut a red release leaves behind. */
export function flawCut(shape: Shape, f: FacetResult, rin = SHAPE_INFO[shape].rinWork): Cut {
  const a = edgeAngle(shape, f.edge) + f.tilt;
  const scale = rin / SHAPE_INFO[shape].rinWork;
  return {
    nx: Math.cos(a),
    ny: Math.sin(a),
    tx: -Math.sin(a),
    ty: Math.cos(a),
    d: rin - f.depth * scale,
    red: true,
    edge: f.edge,
    step: f.step,
  };
}

/** All cuts committed so far (target cut for every facet, plus a flaw cut for each red one). */
export function cutsOf(shape: Shape, facets: readonly FacetResult[], rin?: number): Cut[] {
  const out: Cut[] = [];
  for (const f of facets) {
    out.push(targetCut(shape, f.edge, rin));
    if (!f.green) out.push(flawCut(shape, f, rin));
  }
  return out;
}

/** Signed slack of point (dx, dy) relative to the centre: >= 0 means material is kept. */
export function cutSlack(c: Cut, dx: number, dy: number): number {
  let jag = 0;
  if (c.red) {
    const t = Math.round(dx * c.tx + dy * c.ty);
    jag = (hashUnit(c.edge, c.step, t, 0x7a9) - 0.5) * 0.8;
  }
  return c.d + jag - (dx * c.nx + dy * c.ny);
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
