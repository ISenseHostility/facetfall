import { BALANCE } from './balance';
import { newGuild, TOP_RANK } from './guild';
import { logGem } from './logbook';
import { ITEM_INFO } from './metal';
import { CLIENTS, isFamily } from './orders';
import { barsFor, newSlot } from './setting';
import { MAX_LEVEL } from './tools';
import {
  ACTIVE_KEYS, ITEMS, METALS, METHODS, ORE_GRADES, ORE_STAGES, SHAFTS, SHAPES, SPECIES, TOOLS,
  type ActiveKey, type GemSlot, type GemWant, type GuildState, type Ingot, type LedgerEntry, type Logbook, type Metal, type Order, type OreLot, type Piece,
  type SaveData, type Shaft, type Stone, type Tool, type Trophy,
} from './types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SAVE_KEY = 'facetfall.save';
export const SAVE_VERSION = 4;

/** Which tab plays: the id of the one that opened the workshop last. Only that one may save. */
export const TAB_KEY = 'facetfall.tab';

const noActive = (): Record<ActiveKey, null> => Object.fromEntries(ACTIVE_KEYS.map((k) => [k, null])) as Record<ActiveKey, null>;
const emptyCrucible = (): Record<Metal, number> => Object.fromEntries(METALS.map((m) => [m, 0])) as Record<Metal, number>;

const noTools = (): Record<Tool, number> => Object.fromEntries(TOOLS.map((t) => [t, 0])) as Record<Tool, number>;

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
    logbook: {},
    guild: newGuild(seed),
    tools: noTools(),
    shafts: ['hill'],
    shaft: 'hill',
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

/** A piece without its slots: those are checked against the gems, one by one. */
function validPiece(p: unknown): p is Piece {
  return isObj(p) && isStr(p.id) && isNum(p.serial) && isNum(p.seed) && isOneOf(METALS, p.metal) && isOneOf(ITEMS, p.item) && isVolume(p.volume);
}

const emptySlot = (s: unknown): boolean => isObj(s) && s.stoneId === null && s.style === null && Array.isArray(s.bars) && s.bars.length === 0;

/** A slot with a gem in it that `free` still has. */
function filledSlot(s: unknown, free: ReadonlySet<string>): s is GemSlot {
  if (!isObj(s) || !isStr(s.stoneId) || !free.has(s.stoneId)) return false;
  if (s.style !== 'prong' && s.style !== 'flush') return false;
  return Array.isArray(s.bars) && s.bars.every((b) => isOneOf(['perfect', 'okay', 'rough'], b)) && s.bars.length > 0 && s.bars.length <= barsFor(s.style);
}

function validEntry(e: unknown): e is LedgerEntry {
  return isObj(e) && (e.kind === 'sell' || e.kind === 'buy') && isStr(e.stoneId) && isNum(e.coins) && isNum(e.balance) && isNum(e.at);
}

function readLogbook(raw: unknown): Logbook {
  const book: Logbook = {};
  if (!isObj(raw)) return book;
  for (const species of SPECIES) {
    const cuts = raw[species];
    if (!isObj(cuts)) continue;
    for (const shape of SHAPES) {
      const score = cuts[shape];
      if (isNum(score) && score >= 0 && score <= 100) (book[species] ??= {})[shape] = score;
    }
  }
  return book;
}

const isCount = (v: unknown): v is number => isNum(v) && Number.isInteger(v) && v >= 0;

function validWant(g: unknown): g is GemWant {
  if (!isObj(g) || !isNum(g.min) || g.min < 0 || g.min > 100) return false;
  if (!(g.shape === null || isOneOf(SHAPES, g.shape))) return false;
  return g.of === null || isOneOf(SPECIES, g.of) || isFamily(g.of as GemWant['of']);
}

function validOrder(o: unknown): o is Order {
  if (!isObj(o) || !isStr(o.id) || !isCount(o.client) || o.client >= CLIENTS || !isCount(o.bonus)) return false;
  if (!isCount(o.stars) || o.stars < 1 || o.stars > 3) return false;
  const w = o.want;
  if (!isObj(w) || !Array.isArray(w.gems) || !w.gems.every(validWant)) return false;
  if (!(w.metal === null || isOneOf(METALS, w.metal))) return false;
  if (w.item === null) return w.gems.length === 1;
  return isOneOf(ITEMS, w.item) && w.gems.length <= ITEM_INFO[w.item as Piece['item']].slots;
}

/** A masterpiece in the guild hall: a gem, or a piece with every gem that is in it. */
function validTrophy(t: unknown): t is Trophy {
  if (!isObj(t) || !isCount(t.rank) || t.rank >= TOP_RANK || !Array.isArray(t.stones) || !t.stones.every(validStone)) return false;
  if (t.piece === null) return t.stones.length === 1;
  const free = new Set(t.stones.map((s) => s.id));
  return validPiece(t.piece) && Array.isArray(t.piece.slots) && t.piece.slots.length === ITEM_INFO[t.piece.item].slots && t.piece.slots.every((s) => emptySlot(s) || filledSlot(s, free));
}

/** Upgrade older saves in place. v1 is the first shipped format; v2 adds ore, metal and jewellery; v3 the logbook; v4 the guild. */
function migrate(raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  if (raw.version === 1) {
    raw.ores = {};
    raw.crucible = emptyCrucible();
    raw.ingots = {};
    raw.pieces = {};
    raw.version = 2;
  }
  if (raw.version === 2) {
    // the gems that are still around are the ones it can know about
    const book: Logbook = {};
    if (isObj(raw.stones)) for (const s of Object.values(raw.stones)) if (validStone(s)) logGem(book, s);
    raw.logbook = book;
    raw.version = 3;
  }
  if (raw.version === 3) {
    raw.guild = newGuild(isNum(raw.rng) ? raw.rng : 1);
    raw.tools = noTools();
    raw.shafts = ['hill'];
    raw.shaft = 'hill';
    raw.version = 4;
  }
  return raw;
}

export type ReadResult =
  | {
      ok: true;
      data: SaveData;
      /** Things that were too damaged to keep, and whether anything at all had to be put right. */
      lost: number;
      damaged: boolean;
    }
  | { ok: false; reason: 'unreadable' | 'newer' };

/**
 * Read a save, from storage or from a file. What is damaged is left out or put back to
 * a sensible value, and everything else is kept.
 */
export function readSave(text: string): ReadResult {
  let raw: unknown;
  try {
    raw = migrate(JSON.parse(text));
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  if (!isObj(raw) || !(isObj(raw.stones) || isNum(raw.coins))) return { ok: false, reason: 'unreadable' };
  if (raw.version !== SAVE_VERSION) return { ok: false, reason: isNum(raw.version) && raw.version > SAVE_VERSION ? 'newer' : 'unreadable' };

  let lost = 0;
  let damaged = false;
  const keep = <T extends { id: string }>(rec: unknown, valid: (v: unknown) => v is T): Record<string, T> => {
    if (!isObj(rec)) {
      damaged = true;
      return {};
    }
    const all = Object.entries(rec);
    const good = all.filter((e): e is [string, T] => valid(e[1]) && e[1].id === e[0]);
    lost += all.length - good.length;
    return Object.fromEntries(good);
  };
  const orElse = <T>(ok: boolean, value: unknown, other: T): T => {
    if (ok) return value as T;
    damaged = true;
    return other;
  };

  const stones = keep(raw.stones, validStone);
  const ores = keep(raw.ores, validLot);
  const ingots = keep(raw.ingots, validIngot);
  const pieces = keep(raw.pieces, validPiece);
  // A slot whose gem is gone is empty again, and a gem whose piece is gone goes back on the shelf.
  const free = new Set(Object.values(stones).filter((s) => s.disposition === 'set').map((s) => s.id));
  for (const p of Object.values(pieces)) {
    const slots: unknown[] = Array.isArray(p.slots) ? p.slots : [];
    p.slots = Array.from({ length: ITEM_INFO[p.item].slots }, (_, i) => {
      const s = slots[i];
      if (filledSlot(s, free)) {
        free.delete(s.stoneId!);
        return s;
      }
      return orElse(emptySlot(s), s, newSlot());
    });
  }
  for (const id of free) {
    stones[id]!.disposition = 'kept';
    damaged = true;
  }

  // An order that cannot be read is only a client who left; a rank or a tool is worth telling about.
  const club = isObj(raw.guild) ? raw.guild : {};
  const levels = isObj(raw.tools) ? raw.tools : {};
  const dug: unknown[] = Array.isArray(raw.shafts) ? raw.shafts : [];
  const shafts = SHAFTS.filter((s): s is Shaft => s === 'hill' || dug.includes(s));
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const orders = list(club.orders).filter(validOrder);
  const ledger = (Array.isArray(raw.ledger) ? raw.ledger : []).filter(validEntry);
  const pot = isObj(raw.crucible) ? raw.crucible : {};
  const active = isObj(raw.active) ? raw.active : {};
  const stats = isObj(raw.stats) ? raw.stats : {};
  const fresh = freshSave(1);
  const data: SaveData = {
    version: SAVE_VERSION,
    coins: orElse(isNum(raw.coins) && raw.coins >= 0, raw.coins, ledger[ledger.length - 1]?.balance ?? fresh.coins),
    serial: Math.max(isNum(raw.serial) ? raw.serial : 0, ...[stones, ores, ingots, pieces].flatMap((rec) => Object.values(rec).map((v) => v.serial))),
    rng: isNum(raw.rng) ? raw.rng : fresh.rng,
    stones,
    ores,
    crucible: Object.fromEntries(METALS.map((m) => [m, orElse(isVolume(pot[m]), pot[m], 0)])) as Record<Metal, number>,
    ingots,
    pieces,
    logbook: readLogbook(raw.logbook),
    guild: {
      rank: orElse(isCount(club.rank) && club.rank <= TOP_RANK, club.rank, 0),
      stars: orElse(isCount(club.stars), club.stars, 0),
      filled: isCount(club.filled) ? club.filled : 0,
      // the next order needs a number that is not on the board
      made: Math.max(isCount(club.made) ? club.made : 0, ...orders.map((o) => Number(o.id.slice(3)) || 0)),
      rng: isNum(club.rng) ? club.rng : fresh.guild.rng,
      orders,
      trophies: list(club.trophies).filter(validTrophy),
    } satisfies GuildState,
    tools: Object.fromEntries(TOOLS.map((t) => [t, orElse(isCount(levels[t]) && levels[t] <= MAX_LEVEL, levels[t], 0)])) as SaveData['tools'],
    shafts,
    shaft: shafts.find((s) => s === raw.shaft) ?? 'hill',
    active: Object.fromEntries(ACTIVE_KEYS.map((k) => [k, isStr(active[k]) ? active[k] : null])) as SaveData['active'],
    stats: Object.fromEntries(Object.keys(fresh.stats).map((k) => [k, isNum(stats[k]) ? stats[k] : 0])) as SaveData['stats'],
    settings: { sound: !(isObj(raw.settings) && raw.settings.sound === false) },
    ledger,
  };
  return { ok: true, data, lost, damaged: damaged || lost > 0 };
}

export interface LoadResult {
  data: SaveData;
  notice: string | null;
  fresh: boolean;
}

const BACKUPS = 5;
export const backupKey = (n: number): string => `${SAVE_KEY}.corrupt${n > 1 ? `.${n}` : ''}`;

/**
 * Put a damaged save aside. The first ones stay for good; only the last place is used again.
 * `move`: nothing in it can be used, so where there is no room for two it may leave its own place.
 */
function backUp(storage: StorageLike, text: string, move: boolean): boolean {
  try {
    for (let n = 1; n <= BACKUPS; n++) {
      const old = storage.getItem(backupKey(n));
      if (old === text) return true;
      if (old !== null && n < BACKUPS) continue;
      try {
        storage.setItem(backupKey(n), text);
      } catch {
        if (!move) return false;
        storage.removeItem(SAVE_KEY);
        storage.setItem(backupKey(n), text);
      }
      return true;
    }
  } catch {
    /* no backup, then */
  }
  return false;
}

export function loadSave(storage: StorageLike, seed: number): LoadResult {
  const text = storage.getItem(SAVE_KEY);
  if (text === null) return { data: freshSave(seed), notice: null, fresh: true };
  const r = readSave(text);
  if (r.ok && !r.damaged) return { data: r.data, notice: null, fresh: false };
  const kept = backUp(storage, text, !r.ok) ? ' The old data was kept as a backup.' : '';
  if (r.ok) {
    const what = r.lost > 1 ? `${r.lost} things in it could not be kept.` : r.lost ? 'One thing in it could not be kept.' : 'It has been put right.';
    return { data: r.data, notice: `Part of your save was damaged. ${what} Everything else is here.${kept}`, fresh: false };
  }
  const why = r.reason === 'newer' ? 'Your save is from a newer version of the game' : 'Your save could not be read';
  return { data: freshSave(seed), notice: `${why}, so a new workshop was started.${kept}`, fresh: true };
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
