import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { edgeAngle, edgeDistance, facetOutcome, finishedMask, greenZone, isGreen, markerStep, SHAPE_INFO } from '../src/core/cut';
import { HoldController } from '../src/core/hold';
import { SHAPES } from '../src/core/types';
import { mineStone, newGame, openShell } from './helpers';

function roughStone(seed = 9) {
  const env = newGame(seed);
  const stone = mineStone(env.game, env.clock, 70);
  openShell(env.game, stone);
  return { ...env, id: stone.id };
}

describe('marker sweep', () => {
  it('is quantized to 30 steps, 1.2 s one way, ping-pong', () => {
    expect(markerStep(0)).toBe(0);
    expect(markerStep(39)).toBe(0);
    expect(markerStep(40)).toBe(1);
    expect(markerStep(1199)).toBe(29);
    expect(markerStep(1200)).toBe(29);
    expect(markerStep(1241)).toBe(28);
    expect(markerStep(2400)).toBe(0);
    for (let t = 0; t < 5000; t += 7) {
      const s = markerStep(t);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThan(BALANCE.cut.steps);
    }
  });

  it('green interval is 6 steps (20%), varies per facet and never includes an instant release', () => {
    const starts = new Set<number>();
    for (let seed = 0; seed < 200; seed++)
      for (let f = 0; f < 8; f++) {
        const z = greenZone(seed, f);
        expect(z.end - z.start + 1).toBe(6);
        expect(z.start).toBeGreaterThanOrEqual(3);
        expect(z.end).toBeLessThanOrEqual(29);
        expect(isGreen(markerStep(0), z)).toBe(false);
        starts.add(z.start);
      }
    expect(starts.size).toBeGreaterThan(15);
  });

  it('green endpoints are inclusive and the step beside them is red', () => {
    const z = { start: 10, end: 15 };
    expect(isGreen(9, z)).toBe(false);
    expect(isGreen(10, z)).toBe(true);
    expect(isGreen(15, z)).toBe(true);
    expect(isGreen(16, z)).toBe(false);
  });
});

describe('cutting a gem', () => {
  for (const shape of SHAPES) {
    it(`${shape} takes exactly ${SHAPE_INFO[shape].facets} releases`, () => {
      const { game, id } = roughStone();
      expect(game.chooseShape(id, shape).ok).toBe(true);
      const n = SHAPE_INFO[shape].facets;
      for (let i = 0; i < n; i++) {
        const s = game.stone(id)!;
        const z = game.zoneFor(s);
        const r = game.commitFacet(id, z.start);
        expect(r.ok).toBe(true);
        expect(r.ok && r.finished).toBe(i === n - 1);
      }
      expect(game.stone(id)!.stage).toBe('cut');
      expect(game.commitFacet(id, 0).ok).toBe(false);
      expect(game.stone(id)!.cut.facets).toHaveLength(n);
      expect(game.score(game.stone(id)!)).toBe(100);
    });
  }

  it('green edges keep score, red misses cost 4 each and stay visible on the finished silhouette', () => {
    const { game, id } = roughStone();
    game.chooseShape(id, 'octagon');
    let s = game.stone(id)!;
    let z = game.zoneFor(s);
    expect(game.commitFacet(id, z.end).ok && game.score(game.stone(id)!)).toBe(100); // right edge green
    s = game.stone(id)!;
    z = game.zoneFor(s);
    const red = game.commitFacet(id, z.end + 1);
    expect(red.ok && red.facet.green).toBe(false);
    expect(game.score(game.stone(id)!)).toBe(96);
    s = game.stone(id)!;
    z = game.zoneFor(s);
    game.commitFacet(id, 0); // instant release in red
    expect(game.score(game.stone(id)!)).toBe(92);
    const flawed = finishedMask('octagon', game.stone(id)!.cut.facets);
    const clean = finishedMask('octagon', []);
    let diff = 0;
    for (let i = 0; i < clean.length; i++) if ((flawed[i]! > 0) !== (clean[i]! > 0) || flawed[i] === 2) diff++;
    expect(diff).toBeGreaterThan(4);
  });

  it('every facet of every cut can leave a visible red flaw', () => {
    const zone = { start: 12, end: 17 };
    for (const shape of SHAPES) {
      const clean = finishedMask(shape, []);
      for (let edge = 0; edge < SHAPE_INFO[shape].facets; edge++)
        for (const step of [0, 11, 18, 29]) {
          const flawed = finishedMask(shape, [facetOutcome(edge, step, zone)]);
          let changed = 0;
          for (let i = 0; i < clean.length; i++) if ((flawed[i]! > 0) !== (clean[i]! > 0) || flawed[i] === 2) changed++;
          expect(changed, `${shape} facet ${edge} step ${step}`).toBeGreaterThan(0);
        }
    }
  });

  it('cut order walks around the gem, and only the heart has a notch', () => {
    for (const shape of SHAPES) {
      const n = SHAPE_INFO[shape].facets;
      expect(n).toBeGreaterThanOrEqual(4);
      for (let e = 0; e < n; e++) {
        expect(Number.isFinite(edgeAngle(shape, e))).toBe(true);
        expect(edgeDistance(shape, e)).toBeGreaterThan(3);
        expect(edgeDistance(shape, e)).toBeLessThan(12);
      }
    }
    // the heart's notch is the first facet and cuts down from the top
    expect(edgeAngle('heart', 0)).toBeCloseTo(-Math.PI / 2);
    expect(SHAPE_INFO.round.facets).toBe(12);
    expect(SHAPE_INFO.princess.facets).toBe(4);
    expect(SHAPE_INFO.octagon.facets).toBe(8);
  });

  it('locks the shape choice on the first committed facet', () => {
    const { game, id } = roughStone();
    expect(game.chooseShape(id, 'square').ok).toBe(true);
    expect(game.chooseShape(id, 'hexagon').ok).toBe(true);
    game.commitFacet(id, 5);
    expect(game.chooseShape(id, 'octagon').ok).toBe(false);
    expect(game.stone(id)!.cut.shape).toBe('hexagon');
  });

  it('needs a shape before cutting', () => {
    const { game, id } = roughStone();
    expect(game.commitFacet(id, 12).ok).toBe(false);
  });
});

describe('hold-to-cut input gate', () => {
  it('commits once per hold, from the release time of the holding pointer', () => {
    const h = new HoldController();
    expect(h.down(1, 1000)).toBe(true);
    expect(h.stepNow(1400)).toBe(10);
    // a second finger is ignored
    expect(h.down(2, 1100)).toBe(false);
    expect(h.up(2, 1200)).toBeNull();
    // release (anywhere: the view captures the pointer) commits the quantized step
    expect(h.up(1, 1400)).toBe(10);
    // duplicate release ignored
    expect(h.up(1, 1450)).toBeNull();
    // busy during result + rotation
    expect(h.down(1, 1500)).toBe(false);
    h.ready();
    expect(h.down(1, 1600)).toBe(true);
  });

  it('an immediate release lands on step 0', () => {
    const h = new HoldController();
    h.down(5, 0);
    expect(h.up(5, 0)).toBe(0);
  });

  it('pointercancel / focus loss clears an uncommitted hold without committing', () => {
    const h = new HoldController();
    h.down(1, 0);
    expect(h.cancel()).toBe(true);
    expect(h.up(1, 500)).toBeNull();
    expect(h.phase).toBe('idle');
    expect(h.cancel()).toBe(false);
  });
});
