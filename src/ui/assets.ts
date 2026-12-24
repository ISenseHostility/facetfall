import { SPECIES } from '../core/types';
import { ATLAS, GEM_PALETTES } from '../generated/masks';
import { FORGE_ATLAS } from '../generated/metals';

const STATIC = [
  'bg_mine', 'bg_smash', 'bg_cut', 'bg_polish', 'bg_market', 'bg_collection',
  'bgm_mine', 'bgm_smash', 'bgm_cut', 'bgm_polish', 'bgm_market', 'bgm_collection',
  'ui_panel', 'ui_slot', 'ui_slot_sel', 'ui_slot_empty', 'ui_btn_gold', 'ui_btn_dark', 'ui_btn_off', 'ui_tab',
  'ui_bar', 'ui_fill_gold', 'ui_fill_green', 'ui_fill_violet', 'ui_seg_red', 'ui_seg_orange', 'ui_seg_green', 'ui_marker',
  'ui_hdr', 'ui_hdr_m', 'ui_nav_m', 'ui_sign', 'ui_chain', 'ui_hook',
  'i_pick', 'i_hammer', 'i_cut', 'i_sparkle', 'i_coin', 'i_chest', 'i_lapidary', 'coin8',
  'pick', 'hammer', 'cloth', 'felt', 'pedestal', 'geode16', 'geode_sealed',
  'wallface', 'shell_0', 'shell_1', 'shell_2', 'shell_3',
  'pad_400', 'pad_1000', 'pad_3000',
  'bg_mill', 'bg_furnace', 'bgm_mill', 'bgm_furnace',
  'i_book', 'i_forge', 'i_grind', 'i_sieve', 'i_separate', 'i_smelt', 'i_cast', 'i_set', 'm_pan', 'm_magnet', 'm_froth',
  'bg_guild', 'bgm_guild', 'i_guild', 'star8', 'star8_off', 't_powder', 't_chisel', 't_wheel', 't_paste', 't_loupe', 't_board',
  'wall_ember', 'wall_gallery', 'wall_fern', 'wall_star',
  'mortar', 'pestle', 'sieve', 'tray', 'pan', 'magnet', 'cell', 'furnace', 'bellows_0', 'bellows_1', 'crucible', 'mould',
] as const;

export const IMAGE_NAMES: string[] = [
  ...STATIC,
  ...SPECIES.map((s) => `rough_${s}`),
  // finished gems: one atlas per size, a 32x32 cell per species (row) and cut (column)
  'gems_icon',
  'gems_work',
  // raw ore (metal x lump) and castings (metal x item), 32x32 cells too
  'ores',
  'castings',
];

/**
 * Where each picture is. The build puts a hash of the content in the file name, so a browser
 * can never show a cached picture from an older version next to this code.
 */
const FILES = import.meta.glob<string>('../assets/*.png', { eager: true, query: '?url', import: 'default' });

export function assetUrl(name: string): string {
  const url = FILES[`../assets/${name}.png`];
  if (!url) throw new Error(`no such asset: ${name}`);
  return url;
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

/** Where a name that is not a file of its own sits: [atlas, column, row]. */
function cellOf(name: string): [string, number, number] | null {
  const m = /^(gemw?|ore|cast)_([a-z0-9]+)_([a-z]+)$/.exec(name);
  if (!m) return null;
  const at: [string, number, number] =
    m[1] === 'ore'
      ? ['ores', Number(m[2]), FORGE_ATLAS.metals.indexOf(m[3]!)]
      : m[1] === 'cast'
        ? ['castings', FORGE_ATLAS.items.indexOf(m[2]!), FORGE_ATLAS.metals.indexOf(m[3]!)]
        : [m[1] === 'gemw' ? 'gems_work' : 'gems_icon', ATLAS.shapes.indexOf(m[2]!), ATLAS.species.indexOf(m[3]!)];
  if (!(at[1] >= 0) || at[2] < 0) throw new Error(`no art for ${name}`);
  return at;
}

/**
 * Native RGBA pixels of an asset (cached). These come from an atlas: finished gems
 * `gem_<cut>_<species>` (icon) and `gemw_<cut>_<species>` (workpiece), raw ore
 * `ore_<lump>_<metal>` and castings `cast_<item>_<metal>`.
 */
export function pixels(name: string): ImageData {
  const hit = pixelCache.get(name);
  if (hit) return hit;
  const at = cellOf(name);
  if (at) {
    const [sheetName, col, row] = at;
    const sheet = pixels(sheetName);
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
