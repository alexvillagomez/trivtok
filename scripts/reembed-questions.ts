import "./loadEnv"; // must be first: DB/OpenAI clients read env at import time
import { sql } from "../lib/db/client";
import { recomputeCentroids } from "../lib/db/topics";
import { PRIOR_VARIANCE } from "../lib/rec/difficulty";
import { EMBEDDING_DIM } from "../lib/types";
import { embedAndCompress, embedDedup, embeddingInput } from "../lib/embeddings/embed";

// Replace every question's vectors with real OpenAI embeddings — run this once
// after importing with --local-embeddings (the offline stand-in).
//
//   npx tsx scripts/reembed-questions.ts --yes
//
// Because the whole vector space changes, learned per-user state is carried
// over the only way that stays meaningful:
//   • each user interest is re-pointed at the NEW centroid of the topic it was
//     nearest to (strength / momentum / counts are kept);
//   • ability vectors are reset to the fresh-user prior (they lived in the old space).

const BATCH = 200;

async function main() {
  if (!process.argv.includes("--yes")) {
    console.error("Re-embeds every question with OpenAI and resets ability vectors. Re-run with --yes.");
    await sql.end();
    process.exit(1);
  }

  // 1. remember which topic each interest sits nearest to (old space).
  const interestTopics = await sql<{ id: string; topic_id: string }[]>`
    select ui.id,
           (select t.id from topics t where t.centroid is not null
            order by t.centroid <#> ui.centroid limit 1) as topic_id
    from user_interests ui
  `;

  // 2. re-embed every question.
  const rows = await sql<{ id: string; context: string; question: string; answer: string }[]>`
    select id, context, question, answer from questions order by id
  `;
  console.log(`Re-embedding ${rows.length} questions…`);
  for (let start = 0; start < rows.length; start += BATCH) {
    const chunk = rows.slice(start, start + BATCH);
    const texts = chunk.map(embeddingInput);
    const [rec, dedup] = await Promise.all([embedAndCompress(texts), embedDedup(texts)]);
    await sql.begin(async (tx) => {
      for (let i = 0; i < chunk.length; i++) {
        await tx`
          update questions
          set embedding = ${JSON.stringify(rec[i])}::vector,
              embedding_256 = ${JSON.stringify(dedup[i])}::vector
          where id = ${chunk[i].id}
        `;
      }
    });
    console.log(`  ${Math.min(start + BATCH, rows.length)} / ${rows.length}`);
  }

  // 3. new centroids, then move interests onto them and reset ability.
  const n = await recomputeCentroids();
  for (const it of interestTopics) {
    if (!it.topic_id) continue;
    await sql`
      update user_interests ui set centroid = t.centroid
      from topics t where t.id = ${it.topic_id} and ui.id = ${it.id}
    `;
  }
  const zero = JSON.stringify(new Array(EMBEDDING_DIM).fill(0));
  const prior = JSON.stringify(new Array(EMBEDDING_DIM).fill(PRIOR_VARIANCE));
  await sql`update users set ability_mean = ${zero}::vector, ability_variance = ${prior}::vector`;

  console.log(`Done. ${n} topic centroid(s) recomputed, ${interestTopics.length} interest(s) re-pointed, abilities reset.`);
  await sql.end();
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
