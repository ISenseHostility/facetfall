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
     * Sale price of pure metal per cm³. Same order as real prices, squeezed hard so
     * that iron is still worth smelting.
     */
    metal: { iron: 12, copper: 18, cobalt: 32, silver: 70, platinum: 320, gold: 420 },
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
    /** Gems of the merchant's own on the shelf. The oldest few make way after every gem the player sells. */
    stock: 6,
    turnover: 1,
    /** How many of the gems the player sold last stay on the shelf as well, to buy back. */
    buyBack: 2,
    merchantScoreMin: 35,
    merchantScoreMax: 100,
  },
  /**
   * Deeper shafts. Each is rich in the gems of one colour: `lode` is their share out of 1000,
   * and what is left of the thousand goes to all other species in their usual proportions.
   * The hillside is where everyone starts; its odds are `rarity`.
   */
  shafts: {
    ember: { rank: 1, price: 600, lode: { garnet: 220, citrine: 210, topaz: 150, agate: 110, ruby: 60 } },
    gallery: { rank: 2, price: 2_500, lode: { aquamarine: 230, turquoise: 150, labradorite: 150, lapis: 130, sapphire: 90 } },
    fern: { rank: 3, price: 8_000, lode: { peridot: 210, tourmaline: 190, amethyst: 160, tanzanite: 110, emerald: 80 } },
    star: { rank: 4, price: 25_000, lode: { moonstone: 230, opal: 220, moissanite: 200, diamond: 88, pinkdiamond: 12 } },
  },
  /**
   * What coins can make better. `levels` is what the tool does at level 1, 2 and 3; without it
   * the game plays by the plain numbers in the sections above.
   */
  tools: {
    /** The rank a level is sold from. */
    ranks: [0, 1, 3],
    /** Live taps that fill the meter. */
    pick: { price: [200, 1_200, 6_000], levels: [64, 58, 50] },
    /** Chance that an extraction brings up a second geode. */
    powder: { price: [500, 2_500, 10_000], levels: [0.12, 0.22, 0.35] },
    /** Points for hitting exposed gem. */
    chisel: { price: [150, 900, 4_500], levels: [4, 3, 2] },
    /** Extra green steps on the cutting bar. */
    wheel: { price: [300, 1_800, 8_000], levels: [1, 2, 3] },
    /** How many times as far a rub goes when polishing. */
    paste: { price: [200, 1_000, 5_000], levels: [1.3, 1.6, 2] },
    /** The same for grinding and sieving. */
    mill: { price: [250, 1_200, 6_000], levels: [1.3, 1.7, 2.2] },
    /** Extra green steps on the furnace. */
    lining: { price: [250, 1_200, 6_000], levels: [1, 2, 3] },
    /** Extra green steps on the bars of both settings. */
    loupe: { price: [400, 2_500, 12_000], levels: [1, 2, 3] },
    /** Orders on the board at a time. */
    board: { price: [300, 1_500, 5_000], levels: [4, 5, 6] },
  },
  guild: {
    /** Orders on the board at a time, before it is made bigger. */
    orders: 3,
    /** Stars earned in all before a rank's masterpiece may be shown, and the prize that comes with it. */
    ranks: [
      { stars: 5, prize: 300 },
      { stars: 14, prize: 1_000 },
      { stars: 28, prize: 3_000 },
      { stars: 48, prize: 8_000 },
      { stars: 74, prize: 25_000 },
    ],
    /**
     * An order pays the market price of what is delivered, plus a bonus that is on the order:
     * perStar x stars x (rank + 1), plus this share of what the simplest thing that will do is worth.
     */
    perStar: 25,
    share: 0.5,
    /** What "any gem" counts as in that sum. */
    anyGem: 90,
    /** A species is only asked for by name when some open shaft gives at least this much of it. */
    minChance: 0.06,
    /** What clients come in for, by rank (relative weights). */
    kinds: [
      { cut: 5, colour: 4, species: 0, colourCut: 0, speciesCut: 0, plain: 2, jewel: 0 },
      { cut: 3, colour: 3, species: 3, colourCut: 1, speciesCut: 0, plain: 2, jewel: 3 },
      { cut: 2, colour: 2, species: 3, colourCut: 3, speciesCut: 1, plain: 1, jewel: 5 },
      { cut: 1, colour: 1, species: 3, colourCut: 3, speciesCut: 2, plain: 1, jewel: 6 },
      { cut: 1, colour: 1, species: 3, colourCut: 3, speciesCut: 2, plain: 1, jewel: 6 },
      { cut: 1, colour: 1, species: 3, colourCut: 3, speciesCut: 3, plain: 1, jewel: 7 },
    ],
    /** The lowest grade they will take. */
    grades: [
      { D: 7, C: 3, B: 0, A: 0, S: 0 },
      { D: 1, C: 6, B: 3, A: 0, S: 0 },
      { D: 0, C: 3, B: 6, A: 1, S: 0 },
      { D: 0, C: 1, B: 6, A: 3, S: 0 },
      { D: 0, C: 0, B: 5, A: 5, S: 0 },
      { D: 0, C: 0, B: 3, A: 6, S: 1 },
    ],
    metals: [
      { copper: 1, iron: 1, cobalt: 0, silver: 0, platinum: 0, gold: 0 },
      { copper: 2, iron: 2, cobalt: 2, silver: 2, platinum: 0, gold: 0 },
      { copper: 1, iron: 1, cobalt: 2, silver: 3, platinum: 0, gold: 2 },
      { copper: 0, iron: 0, cobalt: 2, silver: 3, platinum: 1, gold: 3 },
      { copper: 0, iron: 0, cobalt: 1, silver: 2, platinum: 2, gold: 3 },
      { copper: 0, iron: 0, cobalt: 1, silver: 2, platinum: 3, gold: 3 },
    ],
  },
  collection: {
    pageSize: 12,
    /** Gems only. Ingots and jewellery take no room. */
    capacity: 48,
  },
  /** Raw ore. Volumes are whole mm³ (1 cm³ = 1000 mm³). */
  ore: {
    /** Share of the lump that is metal. This is what a grade means. */
    gradeShare: { S: 0.45, A: 0.35, B: 0.26, C: 0.18, D: 0.11 },
    /** How often each grade and metal turns up at the merchant's (relative weights). */
    gradeWeight: { S: 6, A: 16, B: 30, C: 30, D: 18 },
    metalWeight: { iron: 28, copper: 28, cobalt: 16, silver: 16, gold: 7, platinum: 5 },
    /** Lump size: min, max and step. */
    sizeMin: 8_000,
    sizeMax: 16_000,
    sizeStep: 500,
    /** Asking price as a share of what all the metal inside sells for. */
    priceShare: 0.6,
    minPrice: 5,
    /** The merchant takes ore back for this share of the asking price of what is left in it: always a loss. */
    sellShare: 0.7,
    /** Lumps on offer. The oldest few make way after every smelt. */
    stock: 8,
    turnover: 2,
  },
  crush: {
    /** Hitting an area that is already gravel scatters this share of the metal, up to maxLoss in all. */
    scatter: 0.02,
    maxLoss: 0.2,
  },
  grind: {
    /** gravel → grit → sand → dust */
    passes: 3,
    /** Path length per pass, in bowl widths. */
    passWidths: 4,
    brushRadius: 4.2,
  },
  sieve: {
    /** Counted travel to sift a lot, in sieve widths. */
    travel: 18,
    /** Sieve widths per second. Below: dust hardly falls. Above: it flies off. */
    goodMin: 1.8,
    goodMax: 5,
    /** Travel at the wrong speed still counts for this much. */
    slowFactor: 0.2,
    hardFactor: 0.6,
    /** Metal lost per sieve width travelled too hard, and at most. */
    spillPerWidth: 0.035,
    maxLoss: 0.45,
    /** Speed is averaged over this long, so turning round does not read as stopping. */
    smoothMs: 110,
  },
  separate: {
    /** Share of the metal that the wrong method lets go with the waste. */
    wrongLoss: 0.75,
  },
  smelt: {
    /** Time to hold the furnace in the green once it gets there. */
    durationMs: 10_000,
    /** Steps on the temperature bar and how many of them are green. */
    steps: 30,
    zoneSteps: 4,
    /** Top of the bar. The green starts at the metal's melting point. */
    maxCelsius: 2200,
    /** Metal lost per second outside the green. */
    lossPerSecond: 0.025,
    /** Heating by a full blast, cooling, and the warmth cooling works against (bar lengths per second). */
    heat: 0.34,
    cool: 0.24,
    ambient: 0.15,
    /** The air takes this long to build up and die down. */
    airMs: 240,
  },
  cast: {
    /** Metal in a finished piece sells for more than the same metal in an ingot. */
    metalFactor: 1.6,
    /** How long the button is held to fill a mould. Letting go only pauses it: casting never costs metal. */
    pour: { baseMs: 900, msPerCm3: 200, maxMs: 2500 },
  },
  set: {
    /** Four easy bars, one per prong. */
    prong: { bars: 4, sweepMs: 1500, steps: 30, zoneSteps: 10, okaySteps: 4, zoneMinStart: 4 },
    /** One bar, fast, with next to no room. */
    flush: { bars: 1, sweepMs: 900, steps: 30, zoneSteps: 3, okaySteps: 1, zoneMinStart: 6 },
    /**
     * What each bar does to the price of the gem in that slot. Prongs hardly ever fail, so they
     * are good for +24%. Flush often does, so it has to pay enough to be worth more on average.
     */
    effect: {
      prong: { perfect: 0.06, okay: 0.02, rough: -0.08 },
      flush: { perfect: 0.8, okay: 0.4, rough: -0.2 },
    },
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
