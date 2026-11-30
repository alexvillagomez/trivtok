import { sql } from "./client";

// Question bank writes (the importer's insert). pgvector takes the text form
// "[0.1,0.2,...]", which is exactly JSON — so we JSON.stringify on the way in.
// Nothing here reads rows back out: retrieval happens inside next_question().
// No `server-only`: scripts import this.

export type QuestionSeed = {
  topicId: string;
  subtopic: string | null;
  question: string;
  answer: string;
  aliases: string[];
  fact: string;
  difficulty: number;
  embedding: number[]; // 64-D rec vector
  embedding256: number[]; // 256-D near-dup vector
};

/** Keys (topic|question) of cards already stored, to skip re-imports. */
export async function existingCardKeys(topicId: string): Promise<Set<string>> {
  const rows = await sql<{ question: string }[]>`
    select question from questions where topic_id = ${topicId}
  `;
  return new Set(rows.map((r) => cardKey(topicId, r.question)));
}

export function cardKey(topicId: string, question: string): string {
  return `${topicId}|${question}`;
}

/** Insert a batch in one transaction; the unique card index makes repeats a no-op. Returns rows inserted. */
export async function insertQuestions(seeds: QuestionSeed[]): Promise<number> {
  if (seeds.length === 0) return 0;
  return sql.begin(async (tx) => {
    let n = 0;
    for (const q of seeds) {
      const rows = await tx`
        insert into questions
          (topic_id, subtopic, question, answer, aliases, fact, difficulty, embedding, embedding_256)
        values (
          ${q.topicId}, ${q.subtopic}, ${q.question}, ${q.answer}, ${q.aliases}::text[],
          ${q.fact}, ${q.difficulty}, ${JSON.stringify(q.embedding)}::vector, ${JSON.stringify(q.embedding256)}::vector
        )
        on conflict do nothing
        returning id
      `;
      n += rows.length;
    }
    return n;
  });
}
