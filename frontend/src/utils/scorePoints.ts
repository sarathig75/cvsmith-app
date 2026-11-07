import type { AtsCheck } from '../types';

/**
 * A check's points are worth less than that on the score: the score is points earned over points available (the checks that
 * apply), times 100, so a check worth 11 of 125 available adds about 9 to the score. The "+N" shown to the user are score
 * points, so they can never add up to more than the 100 - score that is left (found by the user: 77 + 13 + 13 + 4 = 107).
 */
export const scoreScale = (checks: AtsCheck[]): number => {
  const total = checks.reduce((n, c) => n + c.max, 0);
  return total > 0 ? 100 / total : 1;
};

export const toScorePoints = (raw: number, scale: number): number => Math.round(raw * scale);
