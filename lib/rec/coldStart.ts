import { TARGET_P } from "./difficulty";

/** Keep the constants and formulas mirrored in rec_starter_band() in migration 0008. */
export const COLD_START_TARGET_P = 0.85;
export const COLD_START_ANSWERED_CARDS = 25;
export const STARTER_RECENT_ANSWERS = 4;

export function effectiveTargetP(targetP: number, answeredCards: number): number {
  const target = Math.min(1, Math.max(0, targetP));
  const progress = Math.min(1, Math.max(0, answeredCards) / COLD_START_ANSWERED_CARDS);
  return COLD_START_TARGET_P + (target - COLD_START_TARGET_P) * progress;
}

/**
 * recentCorrect counts wins in the last four answered cards. A miss offsets
 * one win, and skips never enter the window. A short run of wins raises the
 * lower bound too, so the next draw actually gets harder. The floor fades out
 * before the normal recommendation model takes over at 25 answers.
 */
export function starterDifficultyBand(answeredCards: number, recentCorrect: number, targetP = TARGET_P) {
  const answered = Math.max(0, Math.min(COLD_START_ANSWERED_CARDS, answeredCards));
  const windowSize = Math.min(STARTER_RECENT_ANSWERS, answered);
  const correct = Math.max(0, Math.min(windowSize, recentCorrect));
  const netWins = Math.min(3, Math.max(0, correct - (windowSize - correct)));
  const pace = Math.max(0.5, Math.min(1.4, (1 - targetP) / (1 - TARGET_P)));
  const boost = netWins * pace;
  const progress = Math.min(COLD_START_ANSWERED_CARDS, answered + 3 * boost);
  // After a full window of answers, recent misses briefly narrow the pool,
  // even for a returning player. Three wins reopen the ordinary range.
  const recoveryCeiling = windowSize === STARTER_RECENT_ANSWERS && correct < 3
    ? Math.min(1, 1 - 0.16 * (3 - correct) + TARGET_P - targetP)
    : 1;
  const fade = Math.min(1, (COLD_START_ANSWERED_CARDS - answered) / 12);
  return {
    minimum: Math.min(0.48, 0.12 * boost) * fade,
    maximum: Math.min(recoveryCeiling, 0.25 + 0.75 * progress / COLD_START_ANSWERED_CARDS),
    targetP: effectiveTargetP(targetP, progress),
  };
}
