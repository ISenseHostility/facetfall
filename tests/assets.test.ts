import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { GEMW, ROUGH, SHELLS, WALL_DESKTOP, WALL_MOBILE, type BitMask } from '../src/generated/masks';
import { SHAPES, SPECIES } from '../src/core/types';

const dir = resolve(__dirname, '..', 'public', 'assets');

function alphaOf(name: string): { w: number; h: number; a: Uint8Array; rgba: Buffer } {
  const png = PNG.sync.read(readFileSync(resolve(dir, name)));
  const a = new Uint8Array(png.width * png.height);
  for (let i = 0; i < a.length; i++) a[i] = png.data[i * 4 + 3]! > 0 ? 1 : 0;
  return { w: png.width, h: png.height, a, rgba: png.data };
}

function same(mask: BitMask, file: string) {
  const { w, h, a } = alphaOf(file);
  expect([w, h]).toEqual([mask.w, mask.h]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) expect(a[y * w + x]).toBe(mask.rows[y]![x] === '#' ? 1 : 0);
}

describe('hit masks match the shipped art pixel for pixel', () => {
  it('wall faces', () => {
    same(WALL_DESKTOP, 'wallface.png');
    same(WALL_MOBILE, 'wallface_m.png');
  });
  it('sealed shells', () => SHELLS.forEach((m, i) => same(m, `shell_${i}.png`)));
  it('rough gems', () => SPECIES.forEach((sp) => same(ROUGH[sp]!, `rough_${sp}.png`)));
  it('finished workpiece outlines', () => {
    for (const sh of SHAPES) for (const sp of SPECIES) same(GEMW[sh]!, `gemw_${sh}_${sp}.png`);
  });
});

describe('mine wall shows unbroken rock only', () => {
  it('contains no geode grey or crystal colours', () => {
    const gem = new Set<string>();
    // every colour used by the sealed geode crust and by the gem palettes
    for (const f of ['geode_sealed.png', 'rough_ruby.png', 'rough_sapphire.png', 'rough_emerald.png', 'rough_amethyst.png']) {
      const { rgba, a } = alphaOf(f);
      for (let i = 0; i < a.length; i++) if (a[i]) gem.add(`${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`);
    }
    gem.delete('7,5,12'); // shared outline colour
    for (const f of ['wallface.png', 'wallface_m.png']) {
      const { rgba, a } = alphaOf(f);
      for (let i = 0; i < a.length; i++) {
        if (!a[i]) continue;
        expect(gem.has(`${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`)).toBe(false);
      }
    }
  });

  it('every asset the game references exists', () => {
    const needed = ['geode_sealed.png', 'geode16.png', 'pick.png', 'hammer.png', 'pedestal.png', 'felt.png', 'cloth.png'];
    for (const sh of SHAPES) for (const sp of SPECIES) needed.push(`gem_${sh}_${sp}.png`, `gemw_${sh}_${sp}.png`);
    for (const n of needed) expect(existsSync(resolve(dir, n))).toBe(true);
  });
});
