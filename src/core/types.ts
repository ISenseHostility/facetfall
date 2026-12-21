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
  /** For finished player stones: pending decision or kept in the collection. */
  disposition: 'pending' | 'kept' | null;
  listedAt: number | null;
  boughtFor: number | null;
}

export interface LedgerEntry {
  kind: 'sell' | 'buy';
  stoneId: string;
  coins: number;
  balance: number;
  at: number;
}

export interface SaveData {
  version: number;
  coins: number;
  serial: number;
  rng: number;
  stones: Record<string, Stone>;
  active: { smash: string | null; cut: string | null; polish: string | null; collection: string | null };
  stats: { totalTaps: number; extracted: number; sold: number; bought: number };
  settings: { sound: boolean };
  ledger: LedgerEntry[];
}
