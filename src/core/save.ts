import { BALANCE } from './balance';
import { SHAPES, SPECIES, type SaveData, type Stone } from './types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SAVE_KEY = 'facetfall.save';
export const SAVE_VERSION = 1;

export function freshSave(seed: number): SaveData {
  return {
    version: SAVE_VERSION,
    coins: BALANCE.market.startCoins,
    serial: 0,
    rng: seed | 0,
    stones: {},
    active: { smash: null, cut: null, polish: null, collection: null },
    stats: { totalTaps: 0, extracted: 0, sold: 0, bought: 0 },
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
  if (!(s.disposition === null || s.disposition === 'pending' || s.disposition === 'kept')) return false;
  return true;
}

export function validateSave(x: unknown): x is SaveData {
  if (!isObj(x)) return false;
  if (x.version !== SAVE_VERSION) return false;
  if (!isNum(x.coins) || x.coins < 0 || !isNum(x.serial) || !isNum(x.rng)) return false;
  if (!isObj(x.stones)) return false;
  for (const [id, s] of Object.entries(x.stones)) if (!validStone(s) || s.id !== id) return false;
  if (!isObj(x.active) || !isObj(x.stats) || !isObj(x.settings) || !Array.isArray(x.ledger)) return false;
  return true;
}

/** Upgrade older saves in place. v1 is the first shipped format. */
export function migrate(raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  // Future versions: if (raw.version === 1) { ...; raw.version = 2; }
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
