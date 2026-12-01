import "server-only";

import type { FeedCard, InteractionInput, RecommendationMode } from "../types";
import { sql } from "./client";

// The feed loop is a SINGLE in-DB call: next_question() (migration 0003) records
// the finished card (interest + ability + difficulty updates), builds p_t,
// retrieves + scores + samples the next card, logs the impression, and returns
// the card fields. One round-trip per swipe. The rec math lives in lib/rec (the
// oracle) and in the SQL, golden-tested equal by scripts/try-sql-parity.ts.

type NextRow = {
  question_id: string;
  topic_id: string;
  topic_label: string;
  context: string;
  prompt: string;
  answer: string;
  aliases: string[];
  fact: string;
  difficulty: number;
  impression_id: string; // bigint comes back as a string from postgres.js
  mode: RecommendationMode;
  interest_count: number;
};

function toCard(row: NextRow): FeedCard {
  return {
    question: {
      id: row.question_id,
      topicId: row.topic_id,
      topicLabel: row.topic_label,
      context: row.context,
      question: row.prompt,
      answer: row.answer,
      aliases: row.aliases,
      fact: row.fact,
    },
    impressionId: String(row.impression_id),
    mode: row.mode,
    interestCount: row.interest_count,
  };
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Open a feed session: pick and log the first card (routed through the recommender). */
export async function startFeed(
  userId: string,
  sessionId: string,
  excludeIds: string[] = [],
): Promise<FeedCard> {
  const [row] = await sql<NextRow[]>`
    select * from next_question(
      ${userId}::uuid, ${sessionId}::uuid,
      null, null, null, 0, false, null,
      ${excludeIds}::uuid[])`;
  if (!row) throw new Error("No questions are available");
  return toCard(row);
}

/** Record one finished card and get the next — the whole loop in one DB call. */
export async function recordAndNext(input: InteractionInput): Promise<FeedCard> {
  const responseTimeMs = Math.round(clamp(input.responseTimeMs, 0, 3_600_000));
  const attempts = Math.round(clamp(input.attempts, 0, 50));
  const [row] = await sql<NextRow[]>`
    select * from next_question(
      ${input.userId}::uuid, ${input.sessionId}::uuid, ${input.questionId}::uuid,
      ${input.impressionId}::bigint, ${input.outcome}::text, ${attempts}::int,
      ${input.liked}::boolean, ${responseTimeMs}::int, ${input.excludeIds ?? []}::uuid[])`;
  if (!row) throw new Error("No questions are available");
  return toCard(row);
}
