import "./loadEnv"; // must be first: DB/OpenAI clients read env at import time
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { sql } from "../lib/db/client";
import { recomputeCentroids, upsertTopics, type TopicSeed } from "../lib/db/topics";
import { sourceKey, revision, existingRevisions, saveQuestions, type QuestionSeed } from "../lib/db/questions";
import { findExistingDuplicate, inBatchDuplicates } from "../lib/db/dedup";
import { embedAndCompress, embedDedup, embeddingInput } from "../lib/embeddings/embed";
import { localDedupVectors, localRecVectors } from "../lib/embeddings/local";
import { validateBatch, validateQuestion, type AuthoredQuestion } from "../lib/questions/validate";

// --local-embeddings: embed offline (no OpenAI call). Temporary — swap in real
// embeddings later with scripts/reembed-questions.ts.
const LOCAL = process.argv.includes("--local-embeddings");

// Import authored fill-in-the-blank cards.
//   npx tsx scripts/insert-questions.ts content/questions/*.json   (or a directory)
// Per file: validate (drop cards with errors) -> skip cards already in the DB ->
// embed (64-D rec vector + 256-D dedup vector, one text per card) -> near-dup gate
// (double lever: cosine >= 0.80, or >= 0.75 when answers match; within the batch
// and against the bank) -> insert. Finally recompute every topic centroid.

function expandArgs(args: string[]): string[] {
  const files: string[] = [];
  for (const a of args) {
    if (statSync(a).isDirectory()) {
      for (const f of readdirSync(a).sort()) if (f.endsWith(".json")) files.push(join(a, f));
    } else files.push(a);
  }
  return files;
}

function loadTopicSeeds(): TopicSeed[] {
  const file = JSON.parse(readFileSync("content/topics.json", "utf8")) as {
    topics: { id: string; label: string; sortOrder: number }[];
  };
  return file.topics.map((t) => ({ id: t.id, label: t.label, sortOrder: t.sortOrder }));
}

type Summary = { file: string; inserted: number; updated: number; invalid: number; duplicate: number; present: number };

async function importFile(file: string, topicIds: Set<string>): Promise<Summary> {
  const topicId = basename(file, ".json");
  const summary: Summary = { file, inserted: 0, updated: 0, invalid: 0, duplicate: 0, present: 0 };

  let cards: AuthoredQuestion[];
  try {
    cards = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(cards)) throw new Error("top level must be a JSON array");
  } catch (e) {
    console.log(`  cannot parse: ${(e as Error).message}`);
    return summary;
  }
  if (!topicIds.has(topicId)) {
    console.log(`  topic "${topicId}" is not in content/topics.json — skipping file`);
    summary.invalid = cards.length;
    return summary;
  }

  // 1. validate: per-card errors + batch-level duplicate questions drop the card.
  const bad = new Map<number, string[]>();
  const addBad = (i: number, msg: string) => bad.set(i, [...(bad.get(i) ?? []), msg]);
  cards.forEach((q, i) => {
    for (const issue of validateQuestion(q, topicId)) if (issue.level === "error") addBad(i, issue.message);
  });
  for (const { index, issue } of validateBatch(cards)) if (issue.level === "error") addBad(index, issue.message);
  for (const [i, msgs] of bad) console.log(`  invalid #${i} [${cards[i]?.answer ?? "?"}]: ${msgs.join("; ")}`);
  summary.invalid = bad.size;
  let valid = cards.map((q, i) => ({ q, i })).filter(({ i }) => !bad.has(i));

  // 2. skip cards already in the DB
  const have = await existingRevisions(topicId);
  const fresh = valid.filter(({ q }) => have.get(sourceKey(q)) !== revision(q));
  summary.present = valid.length - fresh.length;
  valid = fresh;
  if (valid.length === 0) return summary;

  // 3. embed: ONE text per card, two vector spaces (OpenAI, or the offline
  //    stand-in with --local-embeddings — see lib/embeddings/local.ts)
  const texts = valid.map(({ q }) => embeddingInput(q));
  const [rec, dedup] = LOCAL
    ? [localRecVectors(texts, topicId), localDedupVectors(texts)]
    : await Promise.all([embedAndCompress(texts), embedDedup(texts)]);

  // 4. near-duplicate gate: within the batch, then against the bank
  const dropped = new Set<number>();
  const inBatch = inBatchDuplicates(dedup, valid.map(({ q }) => q.answer));
  for (const [idx, firstIdx] of inBatch) {
    if (have.has(sourceKey(valid[idx].q))) continue;
    dropped.add(idx);
    console.log(`  duplicate (batch) [${valid[idx].q.answer}] ~ #${valid[firstIdx].i}: ${valid[idx].q.question}`);
  }
  const seeds: QuestionSeed[] = [];
  for (let k = 0; k < valid.length; k++) {
    if (dropped.has(k)) continue;
    const { q } = valid[k];
    const existing = have.has(sourceKey(q));
    const hit = existing ? null : await findExistingDuplicate(dedup[k], q.answer);
    if (hit) {
      dropped.add(k);
      console.log(`  duplicate (bank, cos ${hit.sim.toFixed(2)}) [${q.answer}] ~ [${hit.answer}]: ${q.question}`);
      continue;
    }
    seeds.push({ card:q, embedding:rec[k], embedding256:dedup[k] });
    if (existing) summary.updated++;
    else summary.inserted++;
  }
  summary.duplicate = dropped.size;
  await saveQuestions(seeds);
  return summary;
}

async function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  if (LOCAL) console.log("Using OFFLINE local embeddings (--local-embeddings).");
  if (args.length === 0) {
    console.error("usage: npx tsx scripts/insert-questions.ts <file.json | dir> [...]");
    process.exit(1);
  }
  const files = expandArgs(args);

  const seeds = loadTopicSeeds();
  await upsertTopics(seeds);
  const topicIds = new Set(seeds.map((t) => t.id));

  const summaries: Summary[] = [];
  for (const file of files) {
    console.log(`\n${file}`);
    summaries.push(await importFile(file, topicIds));
    const s = summaries[summaries.length - 1];
    console.log(`  -> inserted ${s.inserted}, updated ${s.updated}, invalid ${s.invalid}, duplicate ${s.duplicate}, already present ${s.present}`);
  }

  const centroids = await recomputeCentroids();
  const total = (key: keyof Omit<Summary, "file">) => summaries.reduce((n, s) => n + s[key], 0);
  console.log(
    `\nDone: ${files.length} file(s) — inserted ${total("inserted")}, updated ${total("updated")}, invalid ${total("invalid")}, ` +
      `duplicate ${total("duplicate")}, already present ${total("present")}. Centroids recomputed for ${centroids} topic(s).`,
  );
  await sql.end();
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
