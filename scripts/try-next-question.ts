import "./loadEnv";
import { readFile } from "node:fs/promises";
import { sql } from "../lib/db/client";
import { normalize } from "../lib/vector";

// End-to-end exercise of the in-DB next_question() pipeline.
//
// SAFETY: runs inside ONE transaction in a throwaway schema (rebuild_check) and
// is ALWAYS rolled back — nothing is written to the real database. It applies
// the feed migrations into that schema, loads a small fake bank (3 topics x 10
// cards with clustered random embeddings), and checks:
//   - guest path: mode 'guest' on every card
//   - signed-in path (auth_id set + starting interests): never 'guest'; cold when no interests
//   - every outcome (correct / revealed / timeout / gave_up / null) logs correctly
//   - a seen card is never re-served while unseen ones remain
//   - ability moves only on answered cards; interests form from likes
//   - sign-in hand-over: a guest's learned interests carry over when auth_id is set
// Run: npx tsx scripts/try-next-question.ts

const ROLLBACK = new Error("rollback");
let passed = 0;
let failed = 0;
function ok(cond: boolean, label: string) {
  if (cond) passed++;
  else {
    failed++;
    console.log(`  FAIL: ${label}`);
  }
}

const uuid = () => crypto.randomUUID();
const vec = (v: number[]) => JSON.stringify(v);
const OUTCOMES = ["correct", "revealed", "timeout", "gave_up", null] as const;
type Outcome = (typeof OUTCOMES)[number];

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function run(tx: any) {
  await tx.unsafe("create schema rebuild_check; set local search_path = rebuild_check, public;");
  for (const f of ["0001_schema", "0002_rec_math", "0003_next_question", "0004_question_format_and_cold_start", "0006_context_and_starter_pool", "0007_responsive_starter_difficulty", "0008_gentler_difficulty"]) {
    await tx.unsafe(await readFile(`supabase/migrations/${f}.sql`, "utf8"));
  }

  // --- fake bank: 3 topics x 10 cards, embeddings clustered around a topic axis
  const rand = rng(7);
  const topics = ["alpha", "beta", "gamma"];
  for (const [ti, t] of topics.entries()) {
    await tx`insert into topics (id, label, sort_order) values (${t}, ${t.toUpperCase()}, ${ti})`;
    for (let j = 0; j < 10; j++) {
      const e = Array.from({ length: 64 }, (_, d) => (d === ti * 4 ? 1 : 0) + (rand() - 0.5) * 0.3);
      await tx`
        insert into questions (source_key, topic_id, context, question, answer, aliases, fact, difficulty, authored_difficulty, embedding)
        values (${String(j)}, ${t}, ${`Exploring ${t}`}, ${`In ${t}, question ${j} is ___`}, ${`ans${j}`}, ${["alt"]}::text[],
                ${`fact ${t} ${j}`}, ${0.1 + 0.08 * j}, ${0.1 + 0.08 * j}, ${vec(normalize(e))}::vector)`;
    }
  }
  // topic centroids via the same SQL the app uses
  await tx`update topics t set centroid = l2_normalize(c.a) from
           (select topic_id, avg(embedding) as a from questions group by topic_id) c where c.topic_id = t.id`;

  type Card = {
    question_id: string; topic_id: string; topic_label: string; question: string; context: string; prompt: string;
    answer: string; aliases: string[]; fact: string; difficulty: number; impression_id: string;
    mode: string; interest_count: number;
  };
  const next = async (u: string, s: string, prev?: { card: Card; outcome: Outcome; attempts: number; liked: boolean; ms: number }) => {
    const [c] = prev
      ? await tx<Card[]>`select * from next_question(
          ${u}::uuid, ${s}::uuid, ${prev.card.question_id}::uuid, ${prev.card.impression_id}::bigint,
          ${prev.outcome}::text, ${prev.attempts}::int, ${prev.liked}::boolean, ${prev.ms}::int, '{}'::uuid[])`
      : await tx<Card[]>`select * from next_question(${u}::uuid, ${s}::uuid)`;
    return c;
  };

  // Plays n swipes; returns the served cards. Pattern of outcomes cycles; likes every 3rd card.
  async function play(u: string, s: string, n: number) {
    const served: Card[] = [];
    let card = await next(u, s);
    ok(!!card && !!card.question_id, "first card returned");
    for (let i = 0; i < n; i++) {
      served.push(card);
      const outcome = OUTCOMES[i % OUTCOMES.length];
      const answered = outcome !== null;
      card = await next(u, s, {
        card,
        outcome,
        attempts: answered ? 1 + (i % 3) : 0,
        liked: i % 3 === 0,
        ms: answered ? 6000 : 800,
      });
    }
    served.push(card);
    return served;
  }

  const abilityNorm = async (u: string) => {
    const [r] = await tx<{ n: number }[]>`
      select sqrt(coalesce(sum(x*x),0))::float8 as n from users, unnest(rec_vec_to_arr(ability_mean)) x where id = ${u}`;
    return r.n;
  };

  // ---- (a) guest ------------------------------------------------------------
  console.log("guest path");
  const guest = uuid(), gSession = uuid();
  const gServed = await play(guest, gSession, 25);
  ok(gServed.every((c) => c.mode === "guest"), "guest: every card has mode 'guest'");
  ok(gServed.every((c) => c.question && c.answer && c.fact && c.topic_label && Array.isArray(c.aliases)), "guest: card fields populated");
  ok(new Set(gServed.map((c) => c.question_id)).size === gServed.length, "guest: no repeats while unseen remain (26 of 30)");
  const [gu] = await tx<any[]>`select auth_id, name from users where id = ${guest}`;
  ok(gu && gu.auth_id === null && gu.name === null, "guest: user row created, auth_id null, name null");
  const [gi] = await tx<any[]>`
    select count(*)::int n, count(*) filter (where recommendation_mode = 'guest')::int g from impressions where user_id = ${guest}`;
  ok(gi.n === 26 && gi.g === 26, `guest: 26 impressions all logged as 'guest' (got ${gi.n}/${gi.g})`);
  const outs: any[] = await tx`
    select outcome, answered, correct, attempts, skipped, liked, count(*)::int n
    from interactions where user_id = ${guest} group by 1,2,3,4,5,6 order by 1,4`;
  const byOutcome = (o: string | null) => outs.filter((r) => r.outcome === o).reduce((a, r) => a + r.n, 0);
  ok(byOutcome("correct") === 5 && byOutcome("revealed") === 5 && byOutcome("timeout") === 5 && byOutcome("gave_up") === 5 && byOutcome(null) === 5, "guest: 5 interactions per outcome incl. skips");
  ok(outs.filter((r) => r.outcome === "correct").every((r) => r.answered && r.correct === true && r.attempts >= 1), "guest: correct => answered, correct=true, attempts>=1");
  ok(outs.filter((r) => ["revealed", "timeout", "gave_up"].includes(r.outcome)).every((r) => r.answered && r.correct === false), "guest: revealed/timeout/gave_up => answered, correct=false");
  ok(outs.filter((r) => r.outcome === null).every((r) => !r.answered && r.correct === null && r.attempts === 0 && (r.skipped || r.liked)), "guest: skip => not answered, correct null, attempts 0, quick-skipped (or liked)");
  const [gint] = await tx<any[]>`select count(*)::int n, count(impression_id)::int linked from interactions where user_id = ${guest}`;
  ok(gint.n === 25 && gint.linked === 25, "guest: 25 interactions, all linked to an impression");
  ok((await abilityNorm(guest)) > 0, "guest: ability moved from answered cards");
  const [gUI] = await tx<any[]>`select count(*)::int n from user_interests where user_id = ${guest}`;
  ok(gUI.n > 0, `guest: interests still learned from likes (${gUI.n})`);

  // ---- hand-over: sign the guest in; learned profile takes over ------------------
  console.log("sign-in hand-over");
  await tx`update users set auth_id = ${uuid()}, email = 'a@b.test' where id = ${guest}`;
  const hSession = uuid();
  const hCard = await next(guest, hSession);
  ok(hCard.mode !== "guest" && hCard.mode !== "cold", `hand-over: mode is '${hCard.mode}' (learned interests used)`);
  ok(hCard.interest_count === gUI.n, "hand-over: interest_count carries over");

  // ---- (b) signed-in with no interests => cold -------------------------------------
  console.log("signed-in path");
  const cold = uuid();
  await tx`insert into users (id, auth_id, ability_mean, ability_variance)
           values (${cold}, ${uuid()}, rec_arr_to_vec(array_fill(0.0, array[64])), rec_arr_to_vec(array_fill(5.0, array[64])))`;
  const coldCard = await next(cold, uuid());

  ok(!!coldCard.prompt && coldCard.context.startsWith("Exploring"), "card carries its authored introduction and ask");
  ok(coldCard.mode === "cold" && coldCard.interest_count === 0, "signed-in, no interests: mode 'cold'");

  // ---- (c) signed-in with starting interests ------------------------------------------
  const user = uuid(), session = uuid();
  await tx`insert into users (id, auth_id, ability_mean, ability_variance)
           values (${user}, ${uuid()}, rec_arr_to_vec(array_fill(0.0, array[64])), rec_arr_to_vec(array_fill(5.0, array[64])))`;
  await tx`insert into user_interests (user_id, centroid, strength)
           select ${user}, centroid, 1.0 from topics where id in ('alpha', 'beta')`;
  const served = await play(user, session, 25);
  ok(served.every((c) => c.mode === "interest" || c.mode === "explore"), "signed-in: modes are interest/explore, never guest/cold");
  ok(served.filter((c) => c.mode === "interest").length > 10, "signed-in: mostly 'interest' mode");
  ok(new Set(served.map((c) => c.question_id)).size === served.length, "signed-in: no repeats while unseen remain");
  const alphaBeta = served.filter((c) => c.topic_id !== "gamma").length;
  ok(alphaBeta > served.length / 2, `signed-in: feed favors picked topics (${alphaBeta}/${served.length} from alpha/beta)`);
  const [ui] = await tx<any[]>`
    select count(*) filter (where recommendation_mode = 'interest')::int i, count(primary_interest_id)::int p, count(*)::int n
    from impressions where user_id = ${user}`;
  ok(ui.n === 26 && ui.p === ui.i, "signed-in: impressions logged; primary_interest_id set exactly for 'interest' mode");
  ok((await abilityNorm(user)) > 0, "signed-in: ability moved");
  const [liked] = await tx<any[]>`select count(*)::int n from interactions where user_id = ${user} and liked`;
  ok(liked.n === 9, `signed-in: likes recorded (${liked.n}/9)`);

  // ---- (d) exhaustion: 30-card bank, keep swiping past it => recycles, no error ----------
  console.log("exhaustion");
  const more = await play(user, session, 12); // total 25 + 12 = 37 cards > 30 in the bank
  ok(more.length === 13 && more.every((c) => !!c.question_id), "past the bank size: still serves cards (recycles)");
  const [seen] = await tx<any[]>`select count(distinct question_id)::int n from impressions where user_id = ${user}`;
  ok(seen.n === 30, `all 30 distinct cards were served before recycling (${seen.n})`);

  // Match the feed's initial draw and one-card lookahead. Measure the authored
  // ratings since learned difficulty changes after other players answer.
  const ratings = new Map<string, number>(
    (await tx`select id, authored_difficulty from questions`).map((r: any) => [r.id, r.authored_difficulty]),
  );
  function checkRange(card: Card, minimum: number, maximum: number, label: string) {
    const rating = ratings.get(card.question_id)!;
    ok(rating >= minimum - 1e-6 && rating <= maximum + 1e-6, `${label}: ${rating} within ${minimum}–${maximum}`);
  }
  for (const signedIn of [false, true]) {
    const player = uuid(), opening = uuid();
    if (signedIn) {
      await tx`insert into users (id, auth_id, ability_mean, ability_variance)
               values (${player}, ${uuid()}, rec_arr_to_vec(array_fill(0.0, array[64])), rec_arr_to_vec(array_fill(5.0, array[64])))`;
    }
    const first = await next(player, opening);
    const second = await next(player, opening);
    const finish = (card: Card, outcome: Outcome) =>
      next(player, opening, { card, outcome, attempts: outcome === "correct" ? 1 : 0, liked: false, ms: 1200 });
    checkRange(first, 0, 0.25, "opening card");
    checkRange(second, 0, 0.25, "preloaded card");
    const third = await finish(first, "correct");
    checkRange(third, 0.12, 0.37, "one opening win");
    const fourth = await finish(second, "correct");
    checkRange(fourth, 0.24, 0.49, "two opening wins");
    const fifth = await finish(third, "correct");
    checkRange(fifth, 0.36, 0.61, "three opening wins");
    checkRange(await finish(fourth, null), 0.36, 0.61, "skipping retains the current band");
    checkRange(await finish(fifth, "revealed"), 0.24, 0.55, "a missed answer eases the next selection");
    checkRange(await next(player, uuid()), 0.24, 0.55, "opening progress carries across sessions");
  }

  // ---- (e) like counters ---------------------------------------------------------------------------
  const [lc] = await tx<any[]>`select coalesce(sum(like_count), 0)::int l, coalesce(sum(dislike_count), 0)::int d from questions`;
  ok(lc.l > 0, `question like_count aggregates updated (${lc.l} likes, ${lc.d} dislikes)`);
}

async function main() {
  try {
    await sql.begin(async (tx) => {
      await run(tx);
      throw ROLLBACK; // never commit
    });
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
  console.log(`\nnext_question checks: ${passed} passed, ${failed} failed (rolled back; nothing written).`);
  await sql.end();
  process.exit(failed === 0 ? 0 : 1);
}
main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
