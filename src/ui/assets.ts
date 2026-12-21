import { SPECIES } from '../core/types';
import { ATLAS, GEM_PALETTES } from '../generated/masks';

const STATIC = [
  'bg_mine', 'bg_smash', 'bg_cut', 'bg_polish', 'bg_market', 'bg_collection',
  'bgm_mine', 'bgm_smash', 'bgm_cut', 'bgm_polish', 'bgm_market', 'bgm_collection',
  'ui_panel', 'ui_slot', 'ui_slot_sel', 'ui_slot_empty', 'ui_btn_gold', 'ui_btn_dark', 'ui_btn_off', 'ui_tab',
  'ui_bar', 'ui_fill_gold', 'ui_fill_green', 'ui_fill_violet', 'ui_seg_red', 'ui_seg_orange', 'ui_seg_green', 'ui_marker',
  'ui_hdr', 'ui_hdr_m', 'ui_nav_m',
  'i_pick', 'i_hammer', 'i_cut', 'i_sparkle', 'i_coin', 'i_chest', 'coin8',
  'pick', 'hammer', 'cloth', 'felt', 'pedestal', 'geode16', 'geode_sealed',
  'wallface', 'wallface_m', 'shell_0', 'shell_1', 'shell_2', 'shell_3',
  'pad_400', 'pad_1000', 'pad_3000',
] as const;

export const IMAGE_NAMES: string[] = [
  ...STATIC,
  ...SPECIES.map((s) => `rough_${s}`),
  // finished gems: one atlas per size, a 32x32 cell per species (row) and cut (column)
  'gems_icon',
  'gems_work',
];

export function assetUrl(name: string): string {
  return `${import.meta.env.BASE_URL}assets/${name}.png`;
}

const images = new Map<string, HTMLImageElement>();
const pixelCache = new Map<string, ImageData>();

export async function loadAssets(onProgress?: (done: number, total: number) => void): Promise<void> {
  let done = 0;
  await Promise.all(
    IMAGE_NAMES.map(
      (name) =>
        new Promise<void>((resolve, reject) => {
          const im = new Image();
          im.decoding = 'async';
          im.onload = () => {
            images.set(name, im);
            onProgress?.(++done, IMAGE_NAMES.length);
            resolve();
          };
          im.onerror = () => reject(new Error(`Could not load ${name}.png`));
          im.src = assetUrl(name);
        }),
    ),
  );
}

export function img(name: string): HTMLImageElement {
  const im = images.get(name);
  if (!im) throw new Error(`asset not loaded: ${name}`);
  return im;
}

/**
 * Native RGBA pixels of an asset (cached). Finished gems are named
 * `gem_<cut>_<species>` (icon) and `gemw_<cut>_<species>` (workpiece) and come
 * from their atlas.
 */
export function pixels(name: string): ImageData {
  const hit = pixelCache.get(name);
  if (hit) return hit;
  const m = /^(gemw?)_([a-z]+)_([a-z]+)$/.exec(name);
  if (m) {
    const sheet = pixels(m[1] === 'gemw' ? 'gems_work' : 'gems_icon');
    const col = ATLAS.shapes.indexOf(m[2]!);
    const row = ATLAS.species.indexOf(m[3]!);
    if (col < 0 || row < 0) throw new Error(`no gem art for ${name}`);
    const cell = new ImageData(32, 32);
    for (let y = 0; y < 32; y++) {
      const from = ((row * 32 + y) * sheet.width + col * 32) * 4;
      cell.data.set(sheet.data.subarray(from, from + 32 * 4), y * 32 * 4);
    }
    pixelCache.set(name, cell);
    return cell;
  }
  const im = img(name);
  const c = document.createElement('canvas');
  c.width = im.naturalWidth;
  c.height = im.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(im, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  pixelCache.set(name, data);
  return data;
}

/** Expose the 9-slice and tile images to CSS as custom properties. */
export function installCssImages(root: HTMLElement): void {
  // Resolve against the document: a relative url() inside a custom property would
  // otherwise resolve against the stylesheet that uses it (dist/assets/...).
  for (const n of STATIC) {
    const abs = new URL(assetUrl(n), document.baseURI).href;
    root.style.setProperty(`--img-${n.replace(/_/g, '-')}`, `url("${abs}")`);
  }
}

export type RGB = [number, number, number];

export function hexRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function palette(species: string): RGB[] {
  return (GEM_PALETTES[species] ?? GEM_PALETTES.ruby!).map(hexRgb);
}

export function pixelCanvas(w: number, h: number, cls = ''): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  if (cls) c.className = cls;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return c;
}

export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return ctx;
}
