import { createHash } from "node:crypto";
import type { AuthoredQuestion } from "../questions/validate";
import { sql } from "./client";

// The author key stays with a question through edits to either visible line.
// The revision describes the authored content, independently of its learned rating.
export function sourceKey(q: AuthoredQuestion): string {
  return (
    q.sourceKey ??
    createHash("md5")
      .update(q.context + "\n" + q.question)
      .digest("hex")
  );
}

export function revision(q: AuthoredQuestion): string {
  const fields = [q.subtopic ?? null, q.context, q.question, q.answer, q.aliases, q.fact, q.difficulty];
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

export async function existingRevisions(topicId: string): Promise<Map<string, string | null>> {
  const rows = await sql<{ source_key: string; source_revision: string | null }[]>`
    select source_key, source_revision from questions where topic_id = ${topicId}
  `;
  return new Map(rows.map((r) => [r.source_key, r.source_revision]));
}

export type QuestionSeed = { card: AuthoredQuestion; embedding: number[]; embedding256: number[] };

/** One atomic upsert per topic. Keep the UUID, feedback, and learned difficulty across copy edits. */
export async function saveQuestions(seeds: QuestionSeed[]): Promise<void> {
  if (!seeds.length) return;
  const rows = seeds.map(({ card: q, embedding, embedding256 }) => ({
    source_key: sourceKey(q),
    source_revision: revision(q),
    topic_id: q.topic,
    subtopic: q.subtopic ?? null,
    context: q.context,
    question: q.question,
    answer: q.answer,
    aliases: q.aliases,
    fact: q.fact,
    difficulty: q.difficulty,
    embedding: JSON.stringify(embedding),
    embedding_256: JSON.stringify(embedding256),
  }));
  await sql`
    insert into questions (source_key, source_revision, topic_id, subtopic, context, question, answer, aliases, fact,
                           difficulty, authored_difficulty, embedding, embedding_256)
    select source_key, source_revision, topic_id, subtopic, context, question, answer, aliases, fact,
           difficulty, difficulty, embedding::vector, embedding_256::vector
    from jsonb_to_recordset(${sql.json(rows)}::jsonb) as src (
      source_key text, source_revision text, topic_id text, subtopic text, context text, question text,
      answer text, aliases text[], fact text, difficulty real, embedding text, embedding_256 text)
    on conflict (topic_id, source_key) do update set
      source_revision = excluded.source_revision, subtopic = excluded.subtopic, context = excluded.context,
      question = excluded.question, answer = excluded.answer, aliases = excluded.aliases, fact = excluded.fact,
      difficulty = case when questions.authored_difficulty is distinct from excluded.authored_difficulty
                        then excluded.difficulty else questions.difficulty end,
      authored_difficulty = excluded.authored_difficulty, embedding = excluded.embedding, embedding_256 = excluded.embedding_256
    where questions.source_revision is distinct from excluded.source_revision
  `;
}
