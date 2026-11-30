import "./loadEnv"; // must be first: loads env before DB/API clients are built
import { readFileSync } from "node:fs";
import { recomputeCentroids, upsertTopics, type TopicSeed } from "../lib/db/topics";
import { sql } from "../lib/db/client";

// Upsert the topics from content/topics.json, then recompute every topic's
// centroid = l2_normalize(avg(embedding)) over its questions. Idempotent; run it
// after importing questions (insert-questions.ts already does the same).
// Run: npx tsx scripts/seed-topics.ts

function loadTopicSeeds(path = "content/topics.json"): TopicSeed[] {
  const file = JSON.parse(readFileSync(path, "utf8")) as {
    topics: { id: string; label: string; sortOrder: number }[];
  };
  return file.topics.map((t) => ({ id: t.id, label: t.label, sortOrder: t.sortOrder }));
}

async function main() {
  const seeds = loadTopicSeeds();
  await upsertTopics(seeds);
  const updated = await recomputeCentroids();
  console.log(`upserted ${seeds.length} topics; computed ${updated} centroid(s).`);
  const empty = await sql<{ id: string }[]>`select id from topics where centroid is null order by sort_order`;
  if (empty.length) console.log(`no questions yet (no centroid): ${empty.map((r) => r.id).join(", ")}`);
  await sql.end();
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
