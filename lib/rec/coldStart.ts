/** Difficulty ramp for a new player. Keep constants mirrored in migration 0004. */
export const COLD_START_TARGET_P = 0.85;
export const COLD_START_ANSWERED_CARDS = 25;

/** Prefer familiar answers first, then unlock the full bank over 25 answers. */
export function starterDifficultyCeiling(answeredCards: number): number {
  const progress = Math.min(1, Math.max(0, answeredCards) / COLD_START_ANSWERED_CARDS);
  return 0.25 + 0.75 * progress;
}

/**
 * Start near an 85% expected success rate, then linearly relax to the player's
 * chosen target over their first 25 answered cards. Skips do not advance it.
 */
export function effectiveTargetP(targetP: number, answeredCards: number): number {
  const target = Math.min(1, Math.max(0, targetP));
  const progress = Math.min(1, Math.max(0, answeredCards) / COLD_START_ANSWERED_CARDS);
  return COLD_START_TARGET_P + (target - COLD_START_TARGET_P) * progress;
}
