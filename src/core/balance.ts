/**
 * Every tunable number in one place. Rules read these; views only display them.
 */
export const BALANCE = {
  mining: {
    /** Sliding window: at time t only taps in (t - windowMs, t] count. */
    windowMs: 10_000,
    /** Extract unlocks this long after the first counted press of an attempt. */
    minAttemptMs: 10_000,
    /** Live taps that fill the meter and give a 100 ceiling. */
    fullMeterTaps: 70,
    maxScore: 100,
    /** Depth is cosmetic: metres per lifetime tap. It never changes quality. */
    metresPerTap: 0.05,
  },
  smash: {
    gemHitPenalty: 5,
    patchTarget: 10,
    /** Patches smaller than this (native px) are merged into a neighbour. */
    minPatchArea: 34,
    lloydIterations: 8,
  },
  cut: {
    redPenalty: 4,
    /** One-way sweep time and number of visual (and scoring) steps. */
    sweepMs: 1200,
    steps: 30,
    /** About 20% of the bar. */
    greenSteps: 6,
    /** Earliest green step: an instant release (step 0) is always red. */
    greenMinStart: 3,
    resultMs: 700,
    rotateMs: 450,
  },
  polish: {
    /** Path length per pass, in gem widths. */
    passWidths: 6,
    /** nth backward pad switch costs regressionStep * n points. */
    regressionStep: 2,
    /** Movement below this (gem widths) is jitter and is not counted. */
    minStep: 0.03,
    /** A single move longer than this (gem widths) is a jump, not a rub. */
    maxSegment: 0.6,
    /** Gem widths per second above which motion is implausible. */
    maxSpeed: 30,
    /** Sub-sample length when walking a segment through the silhouette. */
    sampleStep: 0.02,
    /** Cloth radius for visual coverage, native px. */
    brushRadius: 2.6,
  },
  market: {
    startCoins: 500,
    base: {
      agate: 60, turquoise: 90, amethyst: 100, lapis: 110, garnet: 120, topaz: 140,
      aquamarine: 160, emerald: 180, opal: 220, sapphire: 260, ruby: 320, diamond: 400,
    },
    sellFloor: 0.25,
    sellCurve: 1.75,
    buyMarkup: 1.2,
    stockMin: 4,
    stockMax: 8,
    merchantScoreMin: 35,
    merchantScoreMax: 100,
  },
  collection: {
    pageSize: 12,
    capacity: 48,
  },
} as const;

export type Grade = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';

/** Lower bound of each grade band, best first. */
export const GRADE_BANDS: readonly { grade: Grade; min: number }[] = [
  { grade: 'S', min: 95 },
  { grade: 'A', min: 85 },
  { grade: 'B', min: 70 },
  { grade: 'C', min: 55 },
  { grade: 'D', min: 40 },
  { grade: 'F', min: 0 },
];
