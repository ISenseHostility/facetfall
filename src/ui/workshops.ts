import { ORE_STEPS } from '../core/forge';
import type { Game } from '../core/game';
import { ITEM_INFO } from '../core/metal';
import { METALS } from '../core/types';

/** Workshops with several benches, in working order. The tab opens one bench; a sign shows them all. */
export const WORKSHOPS = {
  lapidary: ['smash', 'cut', 'polish'],
  forge: [...ORE_STEPS, 'cast', 'set'],
} as const;
export type WorkshopId = keyof typeof WORKSHOPS;
export type ForgeView = (typeof WORKSHOPS)['forge'][number];
export type BenchId = (typeof WORKSHOPS)[WorkshopId][number];
type RoomId = 'mine' | 'market' | 'guild' | 'collection';
export type ViewId = RoomId | BenchId;
export type NavId = RoomId | WorkshopId;

export const NAV: { id: NavId; label: string; icon: string }[] = [
  { id: 'mine', label: 'Mine', icon: 'i_pick' },
  { id: 'lapidary', label: 'Lapidary', icon: 'i_lapidary' },
  { id: 'forge', label: 'Forge', icon: 'i_forge' },
  { id: 'market', label: 'Market', icon: 'i_coin' },
  { id: 'guild', label: 'Guild', icon: 'i_guild' },
  { id: 'collection', label: 'Collection', icon: 'i_chest' },
];

export const BENCHES: Record<BenchId, { label: string; icon: string; bg: string }> = {
  smash: { label: 'Smash', icon: 'i_hammer', bg: 'smash' },
  cut: { label: 'Cut', icon: 'i_cut', bg: 'cut' },
  polish: { label: 'Polish', icon: 'i_sparkle', bg: 'polish' },
  crush: { label: 'Crush', icon: 'i_hammer', bg: 'mill' },
  grind: { label: 'Grind', icon: 'i_grind', bg: 'mill' },
  sieve: { label: 'Sieve', icon: 'i_sieve', bg: 'mill' },
  separate: { label: 'Separate', icon: 'i_separate', bg: 'mill' },
  smelt: { label: 'Smelt', icon: 'i_smelt', bg: 'furnace' },
  cast: { label: 'Cast', icon: 'i_cast', bg: 'furnace' },
  set: { label: 'Set', icon: 'i_set', bg: 'cut' },
};

const has = (shop: WorkshopId, id: string): boolean => (WORKSHOPS[shop] as readonly string[]).includes(id);
const isBench = (id: string): id is BenchId => has('lapidary', id) || has('forge', id);
export const isWorkshop = (id: string): id is WorkshopId => id === 'lapidary' || id === 'forge';

/** The workshop a view belongs to, or null for the rooms that stand alone. */
export function workshopOf(id: ViewId): WorkshopId | null {
  return has('lapidary', id) ? 'lapidary' : has('forge', id) ? 'forge' : null;
}

/** Title and background of a view. */
export function sceneOf(id: ViewId): { label: string; bg: string } {
  return isBench(id) ? BENCHES[id] : { label: NAV.find((n) => n.id === id)!.label, bg: id };
}

/** Anything the address bar may name after its #. */
export const isPlace = (id: string): id is ViewId | WorkshopId => isBench(id) || NAV.some((n) => n.id === id);

/** What is waiting at every bench: stones, lots of ore, metals in the crucible, pieces with room for a gem. */
export function benchCounts(g: Game): Record<BenchId, number> {
  const f = g.forge;
  const n = {} as Record<BenchId, number>;
  for (const id of WORKSHOPS.lapidary) n[id] = g.queue(id).length;
  for (const id of ORE_STEPS) n[id] = f.queue(id).length;
  n.cast = METALS.filter((m) => f.molten(m) > 0).length;
  n.set = f.settable().length;
  return n;
}

/** The bench a workshop's tab opens: the last one if there is work on it, else where work is furthest along. */
export function benchToOpen(g: Game, shop: WorkshopId, last: BenchId): BenchId {
  const n = benchCounts(g);
  if (n[last]) return last;
  if (shop === 'lapidary') return [...WORKSHOPS.lapidary].reverse().find((s) => n[s] > 0) ?? 'smash';
  const step = [...ORE_STEPS].reverse().find((s) => n[s] > 0);
  if (step) return step;
  const smallest = Math.min(...Object.values(ITEM_INFO).map((i) => i.volume));
  if (METALS.some((m) => g.forge.molten(m) >= smallest)) return 'cast';
  return n.set ? 'set' : 'crush';
}
