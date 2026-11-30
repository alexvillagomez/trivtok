import { sql } from "./client";
import { dot } from "../vector";
import { normalizeAnswer } from "../answer";
import { DEDUP_THRESHOLD, DEDUP_THRESHOLD_SAME_ANSWER } from "../embeddings/embed";

// Semantic near-duplicate detection over the 256-D `embedding_256` space, using a
// DOUBLE LEVER: a hard cosine cutoff, plus a softer cutoff that only fires when
// the correct answers also match (thresholds + rationale in embeddings/embed.ts).
// Two checks make up the import gate:
//   1. inBatchDuplicates — does a candidate duplicate an EARLIER one in the same
//      batch? (pure, in-memory)
//   2. findExistingDuplicate — does a candidate duplicate something already in
//      the bank? (one HNSW probe for the nearest few)
// No `server-only`: scripts import this.

export type DupCandidate = { id: string; question: string; sim: number; answer: string };

/** The double-lever decision: is this (similarity, same-answer?) pair a duplicate? */
export function isDuplicateHit(sim: number, sameAnswer: boolean): boolean {
  if (sim >= DEDUP_THRESHOLD) return true;
  return sameAnswer && sim >= DEDUP_THRESHOLD_SAME_ANSWER;
}

/**
 * The nearest existing questions to a 256-D dedup vector, with each one's answer,
 * as cosine similarity. We pull a few (not just the top-1) so the answer-gated
 * lever can fire when the nearest neighbor is a different-answer cousin but a
 * same-answer twin sits just behind it.
 */
export async function nearestCandidates(vec256: number[], k = 8): Promise<DupCandidate[]> {
  const v = JSON.stringify(vec256);
  return sql<DupCandidate[]>`
    select id, question, answer, (-(embedding_256 <#> ${v}::vector))::float8 as sim
    from questions
    where embedding_256 is not null
    order by embedding_256 <#> ${v}::vector
    limit ${k}
  `;
}

/** First existing question that duplicates this candidate under the double lever, or null. */
export async function findExistingDuplicate(
  vec256: number[],
  answer: string,
): Promise<DupCandidate | null> {
  const a = normalizeAnswer(answer);
  for (const c of await nearestCandidates(vec256)) {
    if (isDuplicateHit(c.sim, normalizeAnswer(c.answer) === a)) return c;
  }
  return null;
}

/**
 * Indices that duplicate an earlier kept candidate within the same batch, under
 * the double lever. Returns droppedIndex -> the earlier index it collided with.
 * Vectors are unit-length, so dot() is cosine similarity.
 */
export function inBatchDuplicates(vecs: number[][], answers: string[]): Map<number, number> {
  const norm = answers.map(normalizeAnswer);
  const kept: number[] = [];
  const dropped = new Map<number, number>();
  for (let i = 0; i < vecs.length; i++) {
    let hit = -1;
    for (const k of kept) {
      if (isDuplicateHit(dot(vecs[i], vecs[k]), norm[i] === norm[k])) {
        hit = k;
        break;
      }
    }
    if (hit >= 0) dropped.set(i, hit);
    else kept.push(i);
  }
  return dropped;
}
