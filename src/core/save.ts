import { BALANCE } from './balance';
import { barsFor } from './setting';
import {
  ACTIVE_KEYS, ITEMS, METALS, METHODS, ORE_GRADES, ORE_STAGES, SHAPES, SPECIES,
  type ActiveKey, type Ingot, type Metal, type OreLot, type Piece, type SaveData, type Stone,
} from './types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SAVE_KEY = 'facetfall.save';
export const SAVE_VERSION = 2;

const noActive = (): Record<ActiveKey, null> => Object.fromEntries(ACTIVE_KEYS.map((k) => [k, null])) as Record<ActiveKey, null>;
const emptyCrucible = (): Record<Metal, number> => Object.fromEntries(METALS.map((m) => [m, 0])) as Record<Metal, number>;

export function freshSave(seed: number): SaveData {
  return {
    version: SAVE_VERSION,
    coins: BALANCE.market.startCoins,
    serial: 0,
    rng: seed | 0,
    stones: {},
    ores: {},
    crucible: emptyCrucible(),
    ingots: {},
    pieces: {},
    active: noActive(),
    stats: { totalTaps: 0, extracted: 0, sold: 0, bought: 0, smelted: 0, cast: 0 },
    settings: { sound: true },
    ledger: [],
  };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const STAGES = ['sealed', 'opening', 'rough', 'cutting', 'cut', 'polishing', 'finished'];

function validStone(s: unknown): s is Stone {
  if (!isObj(s)) return false;
  if (!isStr(s.id) || !isNum(s.serial) || !isNum(s.seed)) return false;
  if (!(SPECIES as readonly string[]).includes(s.species as string)) return false;
  if (s.origin !== 'mined' && s.origin !== 'merchant') return false;
  if (s.owner !== 'player' && s.owner !== 'merchant') return false;
  if (!STAGES.includes(s.stage as string)) return false;
  if (!isNum(s.maxScore) || s.maxScore < 0 || s.maxScore > 100) return false;
  if (!(s.miningTaps === null || isNum(s.miningTaps))) return false;
  if (!Array.isArray(s.damage) || !s.damage.every((d) => isObj(d) && isNum(d.amount) && isStr(d.stage))) return false;
  if (!isObj(s.shell) || !isNum(s.shell.variant) || !Array.isArray(s.shell.removed) || !s.shell.removed.every(isNum))
    return false;
  if (!isObj(s.cut) || !Array.isArray(s.cut.facets)) return false;
  if (!(s.cut.shape === null || (SHAPES as readonly string[]).includes(s.cut.shape as string))) return false;
  if (!s.cut.facets.every((f) => isObj(f) && isNum(f.edge) && isNum(f.step) && typeof f.green === 'boolean' && (f.okay === undefined || typeof f.okay === 'boolean')))
    return false;
  const p = s.polish;
  if (!isObj(p) || !isNum(p.pad) || !isNum(p.passes) || !isNum(p.progress) || !isNum(p.regressions)) return false;
  if (!isStr(p.coverage)) return false;
  if (!(s.disposition === null || s.disposition === 'pending' || s.disposition === 'kept' || s.disposition === 'set')) return false;
  return true;
}

const isOneOf = (list: readonly string[], v: unknown): boolean => isStr(v) && list.includes(v);
/** A volume: whole mm³. */
const isVolume = (v: unknown): v is number => isNum(v) && Number.isInteger(v) && v >= 0;

function validLot(l: unknown): l is OreLot {
  if (!isObj(l) || !isStr(l.id) || !isNum(l.serial) || !isNum(l.seed)) return false;
  if (!isOneOf(METALS, l.metal) || !isOneOf(ORE_GRADES, l.grade) || !isOneOf(ORE_STAGES, l.stage)) return false;
  if (l.owner !== 'player' && l.owner !== 'merchant') return false;
  if (!isVolume(l.size) || !isVolume(l.metalIn)) return false;
  const lost = l.lost;
  if (!isObj(lost) || !['crush', 'sieve', 'separate', 'smelt'].every((k) => isNum(lost[k]) && (lost[k] as number) >= 0)) return false;
  if (!isObj(l.crush) || !isNum(l.crush.variant) || !Array.isArray(l.crush.removed) || !l.crush.removed.every(isNum)) return false;
  if (!isObj(l.grind) || !isNum(l.grind.passes) || !isNum(l.grind.progress) || !isStr(l.grind.coverage)) return false;
  if (!isObj(l.sieve) || !isNum(l.sieve.progress) || !isNum(l.sieve.spill)) return false;
  if (!(l.method === null || isOneOf(METHODS, l.method))) return false;
  const s = l.smelt;
  return isObj(s) && isNum(s.temp) && isNum(s.air) && typeof s.lit === 'boolean' && isNum(s.ms) && isNum(s.outMs);
}

function validIngot(i: unknown): i is Ingot {
  return isObj(i) && isStr(i.id) && isNum(i.serial) && isOneOf(METALS, i.metal) && isVolume(i.volume) && i.volume > 0;
}

function validPiece(p: unknown, stones: Record<string, unknown>): p is Piece {
  if (!isObj(p) || !isStr(p.id) || !isNum(p.serial) || !isNum(p.seed)) return false;
  if (!isOneOf(METALS, p.metal) || !isOneOf(ITEMS, p.item) || !isVolume(p.volume) || !Array.isArray(p.slots)) return false;
  return p.slots.every((s) => {
    if (!isObj(s) || !Array.isArray(s.bars) || !s.bars.every((b) => isOneOf(['perfect', 'okay', 'rough'], b))) return false;
    if (s.stoneId === null) return s.style === null && s.bars.length === 0;
    if (s.style !== 'prong' && s.style !== 'flush') return false;
    const stone = isStr(s.stoneId) ? stones[s.stoneId] : undefined;
    return isObj(stone) && stone.disposition === 'set' && s.bars.length > 0 && s.bars.length <= barsFor(s.style);
  });
}

export function validateSave(x: unknown): x is SaveData {
  if (!isObj(x)) return false;
  if (x.version !== SAVE_VERSION) return false;
  if (!isNum(x.coins) || x.coins < 0 || !isNum(x.serial) || !isNum(x.rng)) return false;
  if (!isObj(x.stones)) return false;
  for (const [id, s] of Object.entries(x.stones)) if (!validStone(s) || s.id !== id) return false;
  const stones = x.stones;
  const all = (rec: unknown, ok: (v: unknown) => boolean): boolean =>
    isObj(rec) && Object.entries(rec).every(([id, v]) => ok(v) && (v as { id: string }).id === id);
  if (!all(x.ores, validLot) || !all(x.ingots, validIngot) || !all(x.pieces, (p) => validPiece(p, stones))) return false;
  const pot = x.crucible;
  if (!isObj(pot) || !METALS.every((m) => isVolume(pot[m]))) return false;
  if (!isObj(x.active) || !isObj(x.stats) || !isObj(x.settings) || !Array.isArray(x.ledger)) return false;
  return true;
}

/** Upgrade older saves in place. v1 is the first shipped format; v2 adds ore, metal and jewellery. */
export function migrate(raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  if (raw.version === 1) {
    raw.ores = {};
    raw.crucible = emptyCrucible();
    raw.ingots = {};
    raw.pieces = {};
    if (isObj(raw.active)) raw.active = { ...noActive(), ...raw.active };
    if (isObj(raw.stats)) raw.stats = { smelted: 0, cast: 0, ...raw.stats };
    raw.version = 2;
  }
  return raw;
}

export interface LoadResult {
  data: SaveData;
  notice: string | null;
  fresh: boolean;
}

export function loadSave(storage: StorageLike, seed: number): LoadResult {
  let text: string | null = null;
  try {
    text = storage.getItem(SAVE_KEY);
  } catch {
    return { data: freshSave(seed), notice: 'Storage is unavailable: progress will not be saved.', fresh: true };
  }
  if (text === null) return { data: freshSave(seed), notice: null, fresh: true };
  try {
    const parsed = migrate(JSON.parse(text));
    if (validateSave(parsed)) return { data: parsed, notice: null, fresh: false };
  } catch {
    /* fall through */
  }
  try {
    storage.setItem(`${SAVE_KEY}.corrupt`, text);
  } catch {
    /* ignore */
  }
  return {
    data: freshSave(seed),
    notice: 'Your save could not be read, so a new workshop was started. The old data was kept as a backup.',
    fresh: true,
  };
}

export function writeSave(storage: StorageLike, data: SaveData): boolean {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  writes = 0;
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.writes++;
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}
