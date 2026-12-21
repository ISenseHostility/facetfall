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
    /** An orange (okay) facet costs this; a green (perfect) one costs nothing. */
    okayPenalty: 2,
    /** One-way sweep time and number of visual (and scoring) steps. */
    sweepMs: 1200,
    steps: 30,
    /** The scoring zone, about 20% of the bar: orange (okay) first, then green (perfect). */
    zoneSteps: 6,
    /** How many of the zone's first steps are orange. */
    okaySteps: 3,
    /** Earliest zone step: an instant release (step 0) is always red. */
    zoneMinStart: 3,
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
  /**
   * How often each species comes out of the wall and into the merchant's stock
   * (relative weights, out of 1000). Common 599, uncommon 150, scarce 167, rare 56,
   * very rare 26, ultra rare 2.
   */
  rarity: {
    agate: 110, amethyst: 100, citrine: 90, turquoise: 80, lapis: 80, labradorite: 75, moonstone: 64,
    garnet: 60, topaz: 45, peridot: 45,
    aquamarine: 35, opal: 35, tourmaline: 35, tanzanite: 31, moissanite: 31,
    sapphire: 28, emerald: 28,
    ruby: 13, diamond: 13,
    pinkdiamond: 2,
  },
  /** Species that get a "Very rare" tag when their shell opens. */
  veryRare: ['ruby', 'diamond'],
  /** Species that get an "Ultra rare" tag instead: about one stone in 500. */
  ultraRare: ['pinkdiamond'],
  market: {
    startCoins: 500,
    /**
     * Sale price at a 100 score is twice this. Follows rough real per-carat prices
     * (agate ~$2 … diamond ~$5,500, pink diamond ~$100,000), compressed (price ∝ real^0.6) so cheap stones still
     * pay, and scaled so the average stone, weighted by rarity, is worth what it was
     * when all species were equally common (≈180).
     */
    base: {
      agate: 15, lapis: 20, turquoise: 35, amethyst: 55, garnet: 75, topaz: 125,
      opal: 180, aquamarine: 250, sapphire: 700, emerald: 850, ruby: 1100, diamond: 1600,
      labradorite: 25, citrine: 50, moonstone: 65, peridot: 130, tourmaline: 220, moissanite: 340, tanzanite: 390,
      pinkdiamond: 9000,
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
