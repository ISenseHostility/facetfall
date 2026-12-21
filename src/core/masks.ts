import type { BitMask } from '../generated/masks';

/** Decoded alpha mask: 1 = opaque pixel. Same pixels the PNG shows. */
export interface Mask {
  w: number;
  h: number;
  data: Uint8Array;
}

const cache = new WeakMap<BitMask, Mask>();

export function decodeMask(m: BitMask): Mask {
  const hit = cache.get(m);
  if (hit) return hit;
  const data = new Uint8Array(m.w * m.h);
  m.rows.forEach((row, y) => {
    for (let x = 0; x < m.w; x++) data[y * m.w + x] = row.charCodeAt(x) === 35 /* # */ ? 1 : 0;
  });
  const out = { w: m.w, h: m.h, data };
  cache.set(m, out);
  return out;
}

export function maskAt(m: Mask, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return false;
  return m.data[y * m.w + x] === 1;
}

/**
 * Map a pointer position to a native sprite pixel. `rect` is the displayed box of
 * a canvas whose backing store is nativeW x nativeH, so the mapping follows the
 * real on-screen scale and offset. Returns null outside the box.
 */
export function toNative(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  nativeW: number,
  nativeH: number,
): { x: number; y: number } | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const fx = ((clientX - rect.left) * nativeW) / rect.width;
  const fy = ((clientY - rect.top) * nativeH) / rect.height;
  if (fx < 0 || fy < 0 || fx >= nativeW || fy >= nativeH) return null;
  return { x: Math.floor(fx), y: Math.floor(fy) };
}

/** Same as toNative but keeps sub-pixel precision (for rubbing paths). */
export function toNativeF(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  nativeW: number,
  nativeH: number,
): { x: number; y: number } {
  return {
    x: ((clientX - rect.left) * nativeW) / rect.width,
    y: ((clientY - rect.top) * nativeH) / rect.height,
  };
}
