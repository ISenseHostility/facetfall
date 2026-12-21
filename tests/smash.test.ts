import { describe, expect, it } from 'vitest';
import { buildShell, classify, coreCount, gemMask, shellMask, SHELL_VARIANTS } from '../src/core/shell';
import { toNative } from '../src/core/masks';
import { SPECIES } from '../src/core/types';
import { gemPixelUnder, mineStone, newGame, openShell, pixelOfPatch } from './helpers';

describe('shell patch layout', () => {
  it('splits every shell into ~10 sizable, contiguous patches that cover it exactly', () => {
    for (let seed = 1; seed <= 120; seed++) {
      for (let v = 0; v < SHELL_VARIANTS; v++) {
        const layout = buildShell(seed * 7919, v);
        const m = shellMask(v);
        expect(layout.count).toBeGreaterThanOrEqual(7);
        expect(layout.count).toBeLessThanOrEqual(12);
        for (let i = 0; i < m.w * m.h; i++) expect(layout.patch[i]! >= 0).toBe(m.data[i] === 1);
        for (let p = 0; p < layout.count; p++) {
          const pix: number[] = [];
          layout.patch.forEach((l, i) => l === p && pix.push(i));
          expect(pix.length).toBeGreaterThanOrEqual(34); // >= 34 native px, ~2000 css px² at 8x
          expect(coreCount(pix, layout.patch, layout.w, layout.h, p)).toBeGreaterThanOrEqual(6);
          // contiguous: flood fill from the first pixel reaches all of them
          const set = new Set(pix);
          const seen = new Set([pix[0]!]);
          const stack = [pix[0]!];
          while (stack.length) {
            const q = stack.pop()!;
            for (const n of [q - 1, q + 1, q - layout.w, q + layout.w]) {
              if (set.has(n) && !seen.has(n) && Math.abs((n % layout.w) - (q % layout.w)) <= 1) {
                seen.add(n);
                stack.push(n);
              }
            }
          }
          expect(seen.size).toBe(pix.length);
        }
      }
    }
  });

  it('every rough gem lies fully under every shell: no crystal before the first hit', () => {
    for (const sp of SPECIES) {
      const gem = gemMask(sp);
      for (let v = 0; v < SHELL_VARIANTS; v++) {
        const layout = buildShell(123, v);
        for (let i = 0; i < gem.data.length; i++) if (gem.data[i]) expect(layout.patch[i]).toBeGreaterThanOrEqual(0);
        // With every patch intact, no pixel classifies as gem.
        for (let y = 0; y < layout.h; y++)
          for (let x = 0; x < layout.w; x++) expect(classify(layout, gem, new Set(), x, y).kind).not.toBe('gem');
      }
    }
  });
});

describe('striking', () => {
  it('rock clears its whole patch in one blow; exposed gem costs 5 and clears nothing; empty does nothing', () => {
    const { game, clock } = newGame(3);
    const stone = mineStone(game, clock, 70);
    expect(stone.maxScore).toBe(100);
    const layout = buildShell(stone.seed, stone.shell.variant);
    // find a patch with gem underneath and one with empty pixels underneath
    let gp = -1;
    for (let p = 0; p < layout.count && gp < 0; p++) if (gemPixelUnder(stone, p)) gp = p;
    expect(gp).toBeGreaterThanOrEqual(0);
    const gpx = gemPixelUnder(stone, gp)!;
    // First blow on that exact pixel: it is rock, so it only reveals.
    const r1 = game.strike(stone.id, gpx.x, gpx.y);
    expect(r1.ok && r1.target.kind).toBe('rock');
    expect(game.score(game.stone(stone.id)!)).toBe(100);
    expect(game.stone(stone.id)!.stage).toBe('opening');
    // Second blow on the same, now exposed, gem pixel hurts and clears nothing.
    const removedBefore = [...game.stone(stone.id)!.shell.removed];
    const r2 = game.strike(stone.id, gpx.x, gpx.y);
    expect(r2.ok && r2.target.kind).toBe('gem');
    expect(r2.ok && r2.damage).toBe(5);
    expect(game.stone(stone.id)!.shell.removed).toEqual(removedBefore);
    expect(game.score(game.stone(stone.id)!)).toBe(95);
    // Outside the silhouette: nothing.
    const r3 = game.strike(stone.id, 0, 0);
    expect(r3.ok && r3.target.kind).toBe('empty');
    expect(game.score(game.stone(stone.id)!)).toBe(95);
  });

  it('finishes when the last patch goes, then refuses further blows', () => {
    const { game, clock } = newGame(5);
    const stone = mineStone(game, clock, 20);
    openShell(game, stone);
    const s = game.stone(stone.id)!;
    expect(s.stage).toBe('rough');
    expect(game.score(s)).toBe(s.maxScore);
    const r = game.strike(stone.id, 16, 16);
    expect(r.ok).toBe(false);
  });

  it('a half-open shell survives save and reload exactly', () => {
    const { game, clock, storage } = newGame(11);
    const stone = mineStone(game, clock, 50);
    const layout = buildShell(stone.seed, stone.shell.variant);
    for (let p = 0; p < Math.floor(layout.count / 2); p++) {
      const px = pixelOfPatch(stone, p);
      game.strike(stone.id, px.x, px.y);
    }
    const before = game.stone(stone.id)!;
    const reloaded = newGame(1, storage, clock).game.stone(stone.id)!;
    expect(reloaded).toEqual(before);
    expect(reloaded.species).toBe(before.species);
    const relayout = buildShell(reloaded.seed, reloaded.shell.variant);
    expect(Array.from(relayout.patch)).toEqual(Array.from(layout.patch));
  });
});

describe('hit testing follows the displayed sprite at any scale and offset', () => {
  const cases = [
    { name: 'desktop 8x', scale: 8, left: 512, top: 248 },
    { name: 'mobile 6x', scale: 6, left: 99, top: 301 },
    { name: 'large 10x', scale: 10, left: 33.5, top: 77.25 },
  ];
  for (const c of cases) {
    it(`maps rock, exposed gem and transparent pixels at ${c.name}`, () => {
      const { game, clock } = newGame(21);
      const stone = mineStone(game, clock, 40);
      const rect = { left: c.left, top: c.top, width: 32 * c.scale, height: 32 * c.scale };
      const at = (x: number, y: number) => {
        // centre and inner corners of the native pixel
        for (const [fx, fy] of [
          [0.5, 0.5],
          [0.05, 0.05],
          [0.95, 0.95],
        ] as const) {
          const n = toNative(c.left + (x + fx) * c.scale, c.top + (y + fy) * c.scale, rect, 32, 32);
          expect(n).toEqual({ x, y });
        }
        return toNative(c.left + (x + 0.5) * c.scale, c.top + (y + 0.5) * c.scale, rect, 32, 32)!;
      };
      const layout = buildShell(stone.seed, stone.shell.variant);
      const gem = gemMask(stone.species);
      // transparent corner
      const t = at(0, 0);
      expect(classify(layout, gem, new Set(), t.x, t.y).kind).toBe('empty');
      // rock
      let gp = -1;
      for (let p = 0; p < layout.count && gp < 0; p++) if (gemPixelUnder(stone, p)) gp = p;
      const g = gemPixelUnder(stone, gp)!;
      const hit = at(g.x, g.y);
      expect(classify(layout, gem, new Set(), hit.x, hit.y)).toEqual({ kind: 'rock', patch: gp });
      // exposed gem after that patch is gone
      expect(classify(layout, gem, new Set([gp]), hit.x, hit.y).kind).toBe('gem');
      // outside the box maps to nothing
      expect(toNative(c.left - 1, c.top + 10, rect, 32, 32)).toBeNull();
      expect(toNative(c.left + 32 * c.scale, c.top + 10, rect, 32, 32)).toBeNull();
    });
  }
});
