import { BALANCE, GRADE_BANDS, type Grade } from './balance';
import type { DamageStage, Stone } from './types';

export function clampScore(value: number, maxScore: number): number {
  return Math.max(0, Math.min(maxScore, value));
}

/** The one grade function. */
export function gradeOf(score: number): Grade {
  const s = Math.max(0, Math.min(100, Math.round(score)));
  for (const band of GRADE_BANDS) if (s >= band.min) return band.grade;
  return 'F';
}

/** Ceiling from live taps at the instant of extraction. A better pickaxe needs fewer for a full meter. */
export function ceilingFromTaps(liveTaps: number, fullMeterTaps: number = BALANCE.mining.fullMeterTaps): number {
  const { maxScore } = BALANCE.mining;
  if (liveTaps <= 0) return 0;
  return Math.min(maxScore, Math.round((maxScore * liveTaps) / fullMeterTaps));
}

export function totalDamage(stone: Pick<Stone, 'damage'>): number {
  return stone.damage.reduce((sum, d) => sum + d.amount, 0);
}

/** Current score: ceiling minus all damage, clamped. Nothing ever adds points back. */
export function scoreOf(stone: Pick<Stone, 'damage' | 'maxScore'>): number {
  return clampScore(stone.maxScore - totalDamage(stone), stone.maxScore);
}

export interface Breakdown {
  ceiling: number;
  byStage: Record<DamageStage, number>;
  final: number;
  grade: Grade;
}

export function breakdownOf(stone: Stone): Breakdown {
  const byStage: Record<DamageStage, number> = { smash: 0, cut: 0, polish: 0 };
  for (const d of stone.damage) byStage[d.stage] += d.amount;
  const final = scoreOf(stone);
  return { ceiling: stone.maxScore, byStage, final, grade: gradeOf(final) };
}
