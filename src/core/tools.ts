import { BALANCE } from './balance';
import type { SaveData, Tool } from './types';

/** What a workshop without the tool has to do with. */
const PLAIN: Record<Tool, number> = {
  pick: BALANCE.mining.fullMeterTaps,
  powder: 0,
  chisel: BALANCE.smash.gemHitPenalty,
  wheel: 0,
  paste: 1,
  mill: 1,
  lining: 0,
  loupe: 0,
  board: BALANCE.guild.orders,
};

export const MAX_LEVEL = BALANCE.tools.ranks.length;

/** What a tool does at a level: see `BALANCE.tools` for what the number means. */
export function toolAt(tool: Tool, level: number): number {
  return level > 0 ? BALANCE.tools[tool].levels[Math.min(level, MAX_LEVEL) - 1]! : PLAIN[tool];
}

/** What a tool does in this workshop. */
export function toolOf(state: Pick<SaveData, 'tools'>, tool: Tool): number {
  return toolAt(tool, state.tools[tool]);
}

/** The next level of a tool: its price and the rank it is sold from. Null when there is none. */
export function nextLevel(state: Pick<SaveData, 'tools'>, tool: Tool): { level: number; price: number; rank: number } | null {
  const have = state.tools[tool];
  if (have >= MAX_LEVEL) return null;
  return { level: have + 1, price: BALANCE.tools[tool].price[have]!, rank: BALANCE.tools.ranks[have]! };
}
