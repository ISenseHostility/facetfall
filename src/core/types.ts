export const SPECIES = [
  'ruby', 'sapphire', 'emerald', 'amethyst', 'diamond', 'topaz',
  'garnet', 'aquamarine', 'opal', 'turquoise', 'agate', 'lapis',
  'moonstone', 'labradorite', 'tourmaline', 'citrine', 'peridot', 'tanzanite', 'moissanite', 'pinkdiamond',
] as const;
export type Species = (typeof SPECIES)[number];

/** Picker order. `step` is the emerald cut (its id avoids a clash with the species). */
export const SHAPES = [
  'round', 'oval', 'princess', 'cushion', 'radiant', 'step', 'asscher', 'baguette',
  'pear', 'heart', 'cabochon', 'marquise', 'trillion', 'rose', 'briolette', 'portuguese', 'oldmine',
  'square', 'hexagon', 'octagon',
] as const;
export type Shape = (typeof SHAPES)[number];

/**
 * sealed    straight from the mine, shell untouched (species hidden)
 * opening   at least one shell patch removed
 * rough     shell gone, waiting for a cut
 * cutting   at least one facet committed
 * cut       every facet committed, waiting for polish
 * polishing polish started (progress or a regression recorded)
 * finished  fully polished; kept, pending a decision, or merchant stock
 */
export type Stage = 'sealed' | 'opening' | 'rough' | 'cutting' | 'cut' | 'polishing' | 'finished';

export type DamageStage = 'smash' | 'cut' | 'polish';

export interface DamageEvent {
  stage: DamageStage;
  amount: number;
  note: string;
  at: number;
}

export interface FacetResult {
  /** Edge index on the chosen shape (0 = first). */
  edge: number;
  /** Quantized marker step at release (0..steps-1). */
  step: number;
  zoneStart: number;
  zoneEnd: number;
  /** Inside the zone (orange or green): the facet is cut true, with no flaw. */
  green: boolean;
  /** Orange: an okay facet. Saves from before orange existed lack it (= perfect). */
  okay?: boolean;
  /** For a red facet: angular error (radians) and extra depth (workpiece px). */
  tilt: number;
  depth: number;
}

export interface PolishState {
  /** Active pad index (0 = 400, 1 = 1000, 2 = 3000). */
  pad: number;
  /** Completed passes, 0..3. */
  passes: number;
  /** Distance rubbed in the current pass, in gem widths. */
  progress: number;
  /** Backward pad switches so far. */
  regressions: number;
  /** Visual coverage of the current pass: hex bitmap of the 32x32 frame. */
  coverage: string;
}

export type Owner = 'player' | 'merchant';

export interface Stone {
  id: string;
  serial: number;
  seed: number;
  species: Species;
  origin: 'mined' | 'merchant';
  owner: Owner;
  stage: Stage;
  createdAt: number;
  /** Live taps at extraction; null when unknown (merchant stock). */
  miningTaps: number | null;
  /** Immutable ceiling, set at extraction. */
  maxScore: number;
  damage: DamageEvent[];
  shell: { variant: number; removed: number[] };
  cut: { shape: Shape | null; facets: FacetResult[] };
  polish: PolishState;
  /** For finished player stones: pending decision, kept in the collection, or set in a piece of jewellery. */
  disposition: 'pending' | 'kept' | 'set' | null;
  listedAt: number | null;
  boughtFor: number | null;
  /** The player sold it once: on the merchant's shelf it is a buy-back, not fresh stock. */
  resold?: boolean;
}

// ---------------------------------------------------------------- mine shafts, tools, the guild

/** Gems by colour: garnet to ruby, lapis to sapphire, green and violet, and the clear and milky ones. */
export const FAMILIES = ['warm', 'blue', 'green', 'pale'] as const;
export type Family = (typeof FAMILIES)[number];

/** Where to dig. The hillside is open from the start. */
export const SHAFTS = ['hill', 'ember', 'gallery', 'fern', 'star'] as const;
export type Shaft = (typeof SHAFTS)[number];

export const TOOLS = ['pick', 'powder', 'chisel', 'wheel', 'paste', 'mill', 'lining', 'loupe', 'board'] as const;
export type Tool = (typeof TOOLS)[number];

/** A gem somebody asks for: a species, a colour or anything, in one cut or any, from a score up. */
export interface GemWant {
  of: Species | Family | null;
  shape: Shape | null;
  min: number;
}

/** What somebody asks for: a loose gem (`item` null), or a piece with these gems set in it. */
export interface Want {
  item: Item | null;
  metal: Metal | null;
  gems: GemWant[];
}

export interface Order {
  id: string;
  /** Who asks: a place in the list of clients. */
  client: number;
  want: Want;
  /** 1 to 3: how hard it is, and how much it does for the player's name. */
  stars: number;
  /** Paid on top of the market price. */
  bonus: number;
}

/** A masterpiece the guild keeps, with its gems. */
export interface Trophy {
  /** The rank the player had when it was made. */
  rank: number;
  piece: Piece | null;
  stones: Stone[];
}

export interface GuildState {
  rank: number;
  /** All stars ever earned. */
  stars: number;
  /** Orders delivered, and orders that ever came in. */
  filled: number;
  made: number;
  /** Clients have their own dice, so that they do not change what comes out of the mine. */
  rng: number;
  orders: Order[];
  trophies: Trophy[];
}

/** Best score of every species and cut the player has finished. */
export type Logbook = Partial<Record<Species, Partial<Record<Shape, number>>>>;

// ---------------------------------------------------------------- metal

/** Order of the art atlases' rows (see art-src/metals.py). */
export const METALS = ['copper', 'iron', 'cobalt', 'silver', 'platinum', 'gold'] as const;
export type Metal = (typeof METALS)[number];

/** Share of metal in the rock, best first. */
export const ORE_GRADES = ['S', 'A', 'B', 'C', 'D'] as const;
export type OreGrade = (typeof ORE_GRADES)[number];

/** Panning, magnetic separation, froth flotation. */
export const METHODS = ['pan', 'magnet', 'froth'] as const;
export type Method = (typeof METHODS)[number];

/**
 * raw          as bought, waiting for the hammer (some areas may be gravel already)
 * gravel       crushed, waiting for the mortar
 * dust         ground to rock dust and ore dust, waiting for the sieve
 * sifted       sieved, waiting for the right separation method
 * concentrate  separated, waiting for the furnace
 * Smelting turns the lot into metal in the crucible, and the lot is gone.
 */
export const ORE_STAGES = ['raw', 'gravel', 'dust', 'sifted', 'concentrate'] as const;
export type OreStage = (typeof ORE_STAGES)[number];

/** Steps where metal can be lost. Grinding only takes effort. */
export type LossStep = 'crush' | 'sieve' | 'separate' | 'smelt';

export interface SmeltState {
  /** Furnace temperature and air flow, both 0..1. */
  temp: number;
  air: number;
  /** The clock starts when the temperature first reaches the green zone. */
  lit: boolean;
  /** Time on the clock, and how much of it was outside the green zone (ms). */
  ms: number;
  outMs: number;
}

export interface OreLot {
  id: string;
  serial: number;
  seed: number;
  metal: Metal;
  grade: OreGrade;
  owner: Owner;
  stage: OreStage;
  createdAt: number;
  boughtFor: number | null;
  /** All volumes are whole mm³. `size` is the lump, `metalIn` the metal its grade puts in it. */
  size: number;
  metalIn: number;
  lost: Record<LossStep, number>;
  crush: { variant: number; removed: number[] };
  grind: { passes: number; progress: number; coverage: string };
  /** Sieve travel that counted, and dust shaken off, both in sieve widths. */
  sieve: { progress: number; spill: number };
  method: Method | null;
  smelt: SmeltState;
}

export interface Ingot {
  id: string;
  serial: number;
  metal: Metal;
  volume: number;
  createdAt: number;
}

export const ITEMS = [
  'charm', 'band', 'ring', 'earrings', 'pendant', 'trilogy', 'brooch',
  'chain', 'bracelet', 'necklace', 'armband', 'crown',
] as const;
export type Item = (typeof ITEMS)[number];

export type SettingStyle = 'prong' | 'flush';

/** One gem slot of a piece. The gem is locked in with the first bar. */
export interface GemSlot {
  stoneId: string | null;
  style: SettingStyle | null;
  /** One result per bar: 4 for prongs, 1 for flush. */
  bars: ('perfect' | 'okay' | 'rough')[];
}

export interface Piece {
  id: string;
  serial: number;
  seed: number;
  metal: Metal;
  item: Item;
  volume: number;
  createdAt: number;
  slots: GemSlot[];
}

export interface LedgerEntry {
  kind: 'sell' | 'buy';
  /** Id of the gem, ore, ingot or piece. */
  stoneId: string;
  coins: number;
  balance: number;
  at: number;
}

/** What lies on each bench. `cast` holds a metal, the others an id. */
export const ACTIVE_KEYS = ['smash', 'cut', 'polish', 'collection', 'crush', 'grind', 'sieve', 'separate', 'smelt', 'cast', 'set'] as const;
export type ActiveKey = (typeof ACTIVE_KEYS)[number];

export interface SaveData {
  version: number;
  coins: number;
  serial: number;
  rng: number;
  stones: Record<string, Stone>;
  /** Ore at the merchant's and in the workshop. */
  ores: Record<string, OreLot>;
  /** Molten metal waiting to be cast, mm³. */
  crucible: Record<Metal, number>;
  ingots: Record<string, Ingot>;
  pieces: Record<string, Piece>;
  logbook: Logbook;
  guild: GuildState;
  /** Level of every tool, 0 to 3. */
  tools: Record<Tool, number>;
  /** Shafts that are open, and the one being dug in. */
  shafts: Shaft[];
  shaft: Shaft;
  active: Record<ActiveKey, string | null>;
  stats: { totalTaps: number; extracted: number; sold: number; bought: number; smelted: number; cast: number };
  settings: { sound: boolean };
  ledger: LedgerEntry[];
}
