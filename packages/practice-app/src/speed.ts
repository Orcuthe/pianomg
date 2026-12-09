/**
 * Speed steps: the − and + beside the speed, and a loop that speeds up as it goes round. Casual moves 5% at a time,
 * closer to Yousician; Traditional keeps 10%. Above full speed is for the speed sheet's slider only.
 */

/** The slowest the − goes. */
export const SLOWEST_STEP = 0.3;

export function speedStep(style: 'traditional' | 'casual'): number {
  return style === 'casual' ? 0.05 : 0.1;
}

/**
 * One step faster (`dir` 1) or slower (-1), landing on the steps (an in-between speed goes to the next step that
 * way), between `SLOWEST_STEP` and full speed. A speed already above full speed comes down to full speed.
 */
export function stepSpeed(speed: number, dir: 1 | -1, step: number): number {
  const at = speed / step;
  const n = dir > 0 ? Math.floor(at + 1e-6) + 1 : Math.ceil(at - 1e-6) - 1;
  const next = Math.round(n * step * 100) / 100;
  return Math.min(1, Math.max(SLOWEST_STEP, next));
}

/**
 * A loop speeding up as it goes: after a round scoring `score`, the speed for the next round, or null to keep it.
 * A good round (80 or more) below full speed goes a step faster; a poor one (under 60) a step slower, but not below
 * the speed the loop started at less two steps, so it doesn't slide right down.
 */
export function roundSpeed(speed: number, score: number, step: number, started: number): number | null {
  if (score >= 80) return speed < 0.995 ? stepSpeed(speed, 1, step) : null;
  if (score < 60) {
    const floor = Math.max(SLOWEST_STEP, Math.round((started - 2 * step) * 100) / 100);
    const next = Math.max(floor, stepSpeed(speed, -1, step));
    return next < speed - 1e-3 ? next : null;
  }
  return null;
}
