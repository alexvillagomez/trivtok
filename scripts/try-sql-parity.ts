import "./loadEnv"; // loads DATABASE_URL before the client builds
import { readFile } from "node:fs/promises";
import { sql } from "../lib/db/client";
import {
  pCorrect,
  updateAbility,
  updateDifficulty,
  difficultyFactor,
} from "../lib/rec/difficulty";
import { engagementSignal } from "../lib/rec/update";
import { momentumDecay, momentumStep } from "../lib/rec/interest";
import { effectiveTargetP, starterDifficultyBand } from "../lib/rec/coldStart";
import {
  likeAdjustment,
  interestActivation,
  exploreProbability,
  DEFAULT_PARAMS,
} from "../lib/rec/priority";
import { normalize } from "../lib/vector";
import type { Ability, Embedding } from "../lib/types";

// Golden test: the in-DB rec math (0002_rec_math.sql) must match the TS oracle
// (lib/rec) bit-for-bit-ish. If this passes, the SQL port of the ability/IRT
// math is trustworthy and the orchestrating next_question() can build on it.
// Safety: everything runs inside ONE transaction in a throwaway schema and is
// ALWAYS rolled back — nothing is ever written to the real database.
// Run: npx tsx scripts/try-sql-parity.ts

const TOL = 1e-9;
const ROLLBACK = new Error("rollback");
let checks = 0;
let failures = 0;

function rand(n = 1) {
  return (Math.random() * 2 - 1) * n;
}
function randVec(): Embedding {
  return normalize(Array.from({ length: 64 }, () => rand()));
}
function randAbility(): Ability {
  return {
    mean: Array.from({ length: 64 }, () => rand(2)),
    variance: Array.from({ length: 64 }, () => 0.05 + Math.random() * 0.95),
  };
}

function check(label: string, ts: number, db: number) {
  checks++;
  const diff = Math.abs(ts - db);
  if (diff > TOL || Number.isNaN(diff)) {
    failures++;
    console.log(`  ✗ ${label}: ts=${ts} db=${db} Δ=${diff}`);
  }
}
function checkVec(label: string, ts: number[], db: number[]) {
  checks++;
  let maxDiff = 0;
  for (let i = 0; i < ts.length; i++) maxDiff = Math.max(maxDiff, Math.abs(ts[i] - db[i]));
  if (maxDiff > TOL || Number.isNaN(maxDiff)) {
    failures++;
    console.log(`  ✗ ${label}: maxΔ=${maxDiff}`);
  }
}

async function main() {
  try {
    await sql.begin(async (tx) => {
      await tx.unsafe("create schema rebuild_check; set local search_path = rebuild_check, public;");
      await tx.unsafe(await readFile("supabase/migrations/0002_rec_math.sql", "utf8"));
      const migration4 = await readFile("supabase/migrations/0004_question_format_and_cold_start.sql", "utf8");
      const coldStartFunction = migration4.match(
        /create or replace function rec_effective_target_p[\s\S]*?\$\$;/,
      )?.[0];
      if (!coldStartFunction) throw new Error("rec_effective_target_p not found in migration 0004");
      await tx.unsafe(coldStartFunction);
      const migration8 = await readFile("supabase/migrations/0008_gentler_difficulty.sql", "utf8");
      const band = migration8.match(/create or replace function rec_starter_band[\s\S]*?\$\$;/)?.[0];
      if (!band) throw new Error("rec_starter_band missing");
      await tx.unsafe(band);
      await run(tx);
      throw ROLLBACK; // never commit
    });
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
  console.log(
    failures === 0
      ? `
SQL rec math matches TS oracle: ${checks} checks passed, 0 failed (tol ${TOL}).`
      : `
${failures} of ${checks} check(s) FAILED - SQL diverges from the TS oracle.`,
  );
  await sql.end();
  process.exit(failures === 0 ? 0 : 1);
}

async function run(tx: any) {
  const CASES = 50;
  for (let k = 0; k < CASES; k++) {
    const ability = randAbility();
    const e = randVec();
    const d = Math.random();
    const correct = Math.random() < 0.5;
    const liked = Math.random() < 0.3;
    const answered = Math.random() < 0.7;
    const rt = Math.floor(Math.random() * 4000);

    // adaptive-priority inputs (0006 helpers)
    const likes = Math.floor(Math.random() * 20);
    const inters = likes + Math.floor(Math.random() * 20);
    const sessMean = Math.random();
    const strength = rand(3);
    const freshRaw = Math.random();
    const fatigue = Math.random();
    const likeAdj = rand(1);
    const skipRate = Math.random();
    const likeRate = Math.random();
    const exploreLevel = Math.random(); // the user's exploration setting in [0,1]
    const targetP = 0.5 + Math.random() * 0.4; // the user's difficulty target
    const answeredCards = k < 26 ? k : Math.floor(Math.random() * 45);
    const recentCorrect = Math.floor(Math.random() * (1 + Math.min(answeredCards, 4)));

    // momentum inputs
    const mom = rand(1); // decayed trace fed into the activation readout
    const momPrev = rand(1); // stored trace before this update
    const momDt = Math.random() * 500; // idle hours since last touch
    const momEng = engagementSignal({ liked, answered, correct: null, responseTimeMs: rt });

    // Everything the DB should compute for this case, in ONE round-trip.
    const [row] = await tx<
      {
        p: number; f: number; g: number; nd: number; nm: number[]; nv: number[];
        la: number; ac: number; ep: number; md: number; mu: number; et: number; minimum: number; maximum: number; effective_target: number;
      }[]
    >`
      with a as (
        select ${ability.mean}::float8[] as mean, ${ability.variance}::float8[] as variance,
               ${e}::float8[] as e, ${d}::float8 as d, ${correct}::boolean as correct
      ), u as (
        select (rec_update_ability(mean, variance, e, d, correct, 1.0)).* from a
      )
      select
        rec_pcorrect(a.mean, a.variance, a.e, a.d, 1.0)                              as p,
        rec_difficulty_factor(rec_pcorrect(a.mean, a.variance, a.e, a.d, 1.0), ${targetP}::float8) as f,
        rec_engagement(${liked}, ${answered}, ${rt})                                 as g,
        rec_update_difficulty(a.d, a.mean, a.variance, a.e, a.correct, 0.02)         as nd,
        u.new_mean                                                                   as nm,
        u.new_variance                                                               as nv,
        rec_like_adj(${likes}, ${inters}, ${sessMean}::float8)                       as la,
        rec_activation(${strength}::float8, ${freshRaw}::float8, ${fatigue}::float8, ${likeAdj}::float8, ${mom}::float8) as ac,
        rec_explore_prob(${skipRate}::float8, ${likeRate}::float8, ${exploreLevel}::float8) as ep,
        rec_momentum_decay(${momPrev}::float8, ${momDt}::float8)                     as md,
        rec_momentum(${momPrev}::float8, ${momDt}::float8, ${momEng}::float8)        as mu,
        rec_effective_target_p(${targetP}::float8, ${answeredCards}::int)             as et,
        band.minimum, band.maximum, band.effective_target
      from a, u, rec_starter_band(${answeredCards}::int, ${recentCorrect}::int, ${targetP}::float8) band`;

    check(`pCorrect[${k}]`, pCorrect(ability, e, d), row.p);
    check(`difficultyFactor[${k}]`, difficultyFactor(pCorrect(ability, e, d), targetP), row.f);
    check(`engagement[${k}]`, engagementSignal({ liked, answered, correct: null, responseTimeMs: rt }), row.g);
    check(`updateDifficulty[${k}]`, updateDifficulty(d, ability, e, correct), row.nd);
    check(`likeAdj[${k}]`, likeAdjustment(likes, inters, sessMean, DEFAULT_PARAMS.likePrior), row.la);
    check(`activation[${k}]`, interestActivation(strength, freshRaw, fatigue, likeAdj, mom, DEFAULT_PARAMS), row.ac);
    check(
      `exploreProb[${k}]`,
      exploreProbability(skipRate, likeRate, { ...DEFAULT_PARAMS, exploreLevel }),
      row.ep,
    );
    check(`momentumDecay[${k}]`, momentumDecay(momPrev, momDt), row.md);
    check(`momentumStep[${k}]`, momentumStep(momPrev, momDt, momEng), row.mu);
    const band = starterDifficultyBand(answeredCards, recentCorrect, targetP);
    check(`starter minimum[${k}]`, band.minimum, row.minimum);
    check(`starter maximum[${k}]`, band.maximum, row.maximum);
    check(`starter target[${k}]`, band.targetP, row.effective_target);
    if (answeredCards >= 25) {
      check("full bank lower bound", 0, row.minimum);
      if (recentCorrect >= 3) check("full bank after recovery", 1, row.maximum);
      else check("difficulty eases after misses", Math.min(1, 1 - 0.16 * (3 - recentCorrect) + 0.7 - targetP), row.maximum);
      check("full bank chosen target", targetP, row.effective_target);
    }
    check(`effectiveTargetP[${k}]`, effectiveTargetP(targetP, answeredCards), row.et);
    const tsA = updateAbility(ability, e, d, correct);
    checkVec(`updateAbility.mean[${k}]`, tsA.mean, row.nm);
    checkVec(`updateAbility.variance[${k}]`, tsA.variance, row.nv);
  }

}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
