import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { ATLAS, FRAME, GEM_CENTER, GEMW, ROUGH, SHELLS, WALL, type BitMask } from '../src/generated/masks';
import { FORGE_ATLAS, HOST_PALETTES, ITEM_SLOTS, METAL_PALETTES, ORE_MASKS, VEIN_PALETTES } from '../src/generated/metals';
import { ITEM_INFO } from '../src/core/metal';
import { facetOutcome, insideCuts, SHAPE_INFO, targetCut } from '../src/core/cut';
import { clawsOn, emptySeat, fitGem, type GemFit } from '../src/core/mount';
import { ITEMS, METALS, SHAPES, SPECIES, type Shape, type Species } from '../src/core/types';

const dir = resolve(__dirname, '..', 'public', 'assets');

type Pixels = { w: number; h: number; a: Uint8Array; rgba: Buffer };
/** Each file is decoded once: the atlases are read cell by cell. */
const decoded = new Map<string, Pixels>();

function alphaOf(name: string): Pixels {
  const known = decoded.get(name);
  if (known) return known;
  const png = PNG.sync.read(readFileSync(resolve(dir, name)));
  const a = new Uint8Array(png.width * png.height);
  for (let i = 0; i < a.length; i++) a[i] = png.data[i * 4 + 3]! > 0 ? 1 : 0;
  const px = { w: png.width, h: png.height, a, rgba: png.data };
  decoded.set(name, px);
  return px;
}

function sameAlpha(mask: BitMask, w: number, h: number, a: Uint8Array, what: string) {
  expect([w, h]).toEqual([mask.w, mask.h]);
  let bad = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x] !== (mask.rows[y]![x] === '#' ? 1 : 0)) bad++;
  expect(bad, what).toBe(0);
}

function same(mask: BitMask, file: string) {
  const { w, h, a } = alphaOf(file);
  sameAlpha(mask, w, h, a, file);
}

/** One 32x32 cell of a finished-gem atlas (rows are species, columns are cuts). */
function cell(atlas: string, shape: Shape, species: Species) {
  const { w, a } = alphaOf(atlas);
  const col = ATLAS.shapes.indexOf(shape);
  const row = ATLAS.species.indexOf(species);
  expect(col).toBeGreaterThanOrEqual(0);
  expect(row).toBeGreaterThanOrEqual(0);
  const out = new Uint8Array(FRAME * FRAME);
  for (let y = 0; y < FRAME; y++)
    for (let x = 0; x < FRAME; x++) out[y * FRAME + x] = a[(row * FRAME + y) * w + col * FRAME + x]!;
  return out;
}

describe('hit masks match the shipped art pixel for pixel', () => {
  it('wall faces', () => {
    same(WALL, 'wallface.png');
  });
  it('sealed shells', () => SHELLS.forEach((m, i) => same(m, `shell_${i}.png`)));
  it('rough gems', () => SPECIES.forEach((sp) => same(ROUGH[sp]!, `rough_${sp}.png`)));
  it('finished workpiece outlines', () => {
    for (const sh of SHAPES) for (const sp of SPECIES) sameAlpha(GEMW[sh]!, FRAME, FRAME, cell('gems_work.png', sh, sp), `${sh} ${sp}`);
  });
  it('atlases hold one cell per species and cut', () => {
    expect([...ATLAS.species]).toEqual([...SPECIES]);
    expect([...ATLAS.shapes]).toEqual([...SHAPES]);
    for (const f of ['gems_icon.png', 'gems_work.png']) {
      const { w, h } = alphaOf(f);
      expect([w, h]).toEqual([SHAPES.length * FRAME, SPECIES.length * FRAME]);
    }
    for (const sh of SHAPES)
      for (const sp of SPECIES) {
        const icon = cell('gems_icon.png', sh, sp);
        expect(icon.some((v) => v === 1), `${sh} ${sp}`).toBe(true);
      }
  });
});

describe('forge art', () => {
  /** One 32x32 cell of a sheet, by column and row. */
  const at = (sheet: string, col: number, row: number) => {
    const { w, a } = alphaOf(sheet);
    const out = new Uint8Array(FRAME * FRAME);
    for (let y = 0; y < FRAME; y++) for (let x = 0; x < FRAME; x++) out[y * FRAME + x] = a[(row * FRAME + y) * w + col * FRAME + x]!;
    return out;
  };

  it('lists metals and pieces in the order the rules do', () => {
    expect(FORGE_ATLAS.metals).toEqual([...METALS]);
    expect(FORGE_ATLAS.items).toEqual(['ingot', ...ITEMS]);
    for (const p of [METAL_PALETTES, HOST_PALETTES, VEIN_PALETTES]) expect(Object.keys(p).sort()).toEqual([...METALS].sort());
  });

  it('hits raw ore exactly where it is drawn, for every metal', () => {
    const { w, h } = alphaOf('ores.png');
    expect([w, h]).toEqual([ORE_MASKS.length * FRAME, METALS.length * FRAME]);
    METALS.forEach((m, row) => ORE_MASKS.forEach((mask, col) => sameAlpha(mask, FRAME, FRAME, at('ores.png', col, row), `${m} ore ${col}`)));
  });

  it('has a casting of every piece in every metal, one outline per piece', () => {
    const { w, h } = alphaOf('castings.png');
    expect([w, h]).toEqual([(ITEMS.length + 1) * FRAME, METALS.length * FRAME]);
    FORGE_ATLAS.items.forEach((item, col) => {
      const first = at('castings.png', col, 0);
      expect(first.reduce((n, v) => n + v, 0), item).toBeGreaterThan(60);
      METALS.forEach((m, row) => expect(at('castings.png', col, row), `${m} ${item}`).toEqual(first));
    });
  });

  it('has as many gem slots as the rules give a piece, with room for every cut, its metal and an outline', () => {
    for (const item of ITEMS) {
      const slots = ITEM_SLOTS[item]!;
      expect(slots.length, item).toBe(ITEM_INFO[item].slots);
      for (const s of slots)
        for (const g of [emptySeat(s), ...SHAPES.map((sh) => fitGem(sh, [], s))]) {
          const edge = s.rim + 1;
          expect(Math.min(g.x, g.y) - edge, item).toBeGreaterThanOrEqual(0);
          expect(Math.max(g.x + g.w, g.y + g.h) + edge, item).toBeLessThanOrEqual(FRAME);
          expect(Math.max(g.w, g.h), item).toBeLessThanOrEqual(s.d);
        }
    }
  });
});

describe('gems in jewellery', () => {
  const rows = (g: GemFit) => Array.from({ length: g.h }, (_, y) => Array.from(g.mask.subarray(y * g.w, (y + 1) * g.w), (v) => (v ? '#' : '.')).join(''));
  const width = (row: string) => row.replace(/\./g, '').length;
  const pendant = ITEM_SLOTS.pendant![0]!;

  it('keep the outline of their cut: same on both sides, and told apart', () => {
    for (const item of ITEMS)
      for (const s of ITEM_SLOTS[item]!)
        for (const sh of SHAPES) for (const row of rows(fitGem(sh, [], s))) expect([...row].reverse().join(''), `${item} ${sh}`).toBe(row);
    const heart = rows(fitGem('heart', [], pendant));
    expect(heart[0], 'the notch between the lobes').toMatch(/^\.*#+\.+#+\.*$/);
    expect(width(heart.at(-1)!)).toBeLessThanOrEqual(4);
    const pear = rows(fitGem('pear', [], pendant));
    expect(width(pear[0]!)).toBeLessThanOrEqual(4);
    expect(width(pear[Math.floor(pear.length * 0.65)]!)).toBeGreaterThanOrEqual(10);
    const flat = fitGem('baguette', [], pendant);
    expect(flat.w).toBeGreaterThan(flat.h * 1.8);
    expect(flat.mask.every((v) => v === 1)).toBe(true);
    for (const sh of ['princess', 'square'] as const) for (const item of ITEMS) for (const s of ITEM_SLOTS[item]!) expect(fitGem(sh, [], s).w, `${sh} in a ${item}`).toBe(fitGem(sh, [], s).h);
    const kinds = ['round', 'oval', 'princess', 'baguette', 'pear', 'heart', 'marquise', 'trillion'] as const;
    expect(new Set(kinds.map((sh) => rows(fitGem(sh, [], pendant)).join('\n'))).size).toBe(kinds.length);
  });

  it('show their missed facets', () => {
    for (const sh of SHAPES) {
      const zone = { start: 10, perfectStart: 13, end: 15 };
      const facets = Array.from({ length: SHAPE_INFO[sh].facets }, (_, e) => facetOutcome(e, 29, zone));
      expect(facets.every((f) => !f.green)).toBe(true);
      const clean = fitGem(sh, [], pendant);
      const poor = fitGem(sh, facets, pendant);
      expect([poor.x, poor.y, poor.w, poor.h]).toEqual([clean.x, clean.y, clean.w, clean.h]);
      const size = (g: GemFit) => g.mask.reduce((n, v) => n + v, 0);
      expect(size(poor), sh).toBeLessThan(size(clean));
      expect(poor.mask.every((v, i) => !v || clean.mask[i] === 1), sh).toBe(true);
    }
  });

  it('are held by four prongs on their edge, clockwise from the top left', () => {
    for (const item of ITEMS)
      for (const s of ITEM_SLOTS[item]!)
        for (const sh of SHAPES) {
          const g = fitGem(sh, [], s);
          const claws = clawsOn(g);
          expect(claws.map((c) => [c.sx, c.sy])).toEqual([[-1, -1], [1, -1], [1, 1], [-1, 1]]);
          for (const c of claws) {
            const on = (x: number, y: number) => x >= g.x && y >= g.y && x < g.x + g.w && y < g.y + g.h && g.mask[(y - g.y) * g.w + x - g.x] === 1;
            expect(on(c.x, c.y), `${item} ${sh}`).toBe(true);
            expect(on(c.x + c.sx, c.y + c.sy), `${item} ${sh}`).toBe(false);
          }
          expect(new Set(claws.map((c) => `${c.x},${c.y}`)).size, `${item} ${sh}`).toBe(4);
        }
  });
});

describe('cut geometry', () => {
  it('clean facets carve exactly the shipped workpiece outline of every cut', () => {
    for (const sh of SHAPES) {
      const cuts = Array.from({ length: SHAPE_INFO[sh].facets }, (_, e) => targetCut(sh, e));
      const body = new Uint8Array(FRAME * FRAME);
      for (let y = 0; y < FRAME; y++)
        for (let x = 0; x < FRAME; x++) if (insideCuts(cuts, x - GEM_CENTER.x, y - GEM_CENTER.y)) body[y * FRAME + x] = 1;
      // the art adds a one-pixel outline around the body
      const grown = new Uint8Array(body);
      for (let y = 0; y < FRAME; y++)
        for (let x = 0; x < FRAME; x++)
          if (!body[y * FRAME + x])
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx >= 0 && ny >= 0 && nx < FRAME && ny < FRAME && body[ny * FRAME + nx]) grown[y * FRAME + x] = 1;
            }
      sameAlpha(GEMW[sh]!, FRAME, FRAME, grown, sh);
    }
  });

  it('every rough crystal holds every cut with room for its outline', () => {
    for (const sp of SPECIES) {
      const rough = ROUGH[sp]!;
      for (const sh of SHAPES) {
        const w = GEMW[sh]!;
        for (let y = 0; y < FRAME; y++)
          for (let x = 0; x < FRAME; x++) if (w.rows[y]![x] === '#') expect(rough.rows[y]![x], `${sp} ${sh}`).toBe('#');
      }
    }
  });
});

describe('mine wall shows unbroken rock only', () => {
  it('contains no geode grey or crystal colours', () => {
    const gem = new Set<string>();
    // every colour used by the sealed geode crust and by the gem palettes
    for (const f of ['geode_sealed.png', ...SPECIES.map((sp) => `rough_${sp}.png`)]) {
      const { rgba, a } = alphaOf(f);
      for (let i = 0; i < a.length; i++) if (a[i]) gem.add(`${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`);
    }
    gem.delete('7,5,12'); // shared outline colour
    for (const f of ['wallface.png']) {
      const { rgba, a } = alphaOf(f);
      for (let i = 0; i < a.length; i++) {
        if (!a[i]) continue;
        expect(gem.has(`${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`)).toBe(false);
      }
    }
  });

  it('every asset the game references exists', () => {
    const needed = ['geode_sealed.png', 'geode16.png', 'pick.png', 'hammer.png', 'pedestal.png', 'felt.png', 'cloth.png'];
    needed.push('gems_icon.png', 'gems_work.png', 'ui_seg_red.png', 'ui_seg_orange.png', 'ui_seg_green.png');
    for (const sp of SPECIES) needed.push(`rough_${sp}.png`);
    for (const n of needed) expect(existsSync(resolve(dir, n))).toBe(true);
  });
});
