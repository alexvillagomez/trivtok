# Rusty Trivia

Play at [rustytrivia.vercel.app](https://rustytrivia.vercel.app).

Reference collections and data licenses are listed in the [question credits](https://rustytrivia.vercel.app/question-credits).

**An endless trivia road trip with Rusty, a freckled copper car who drives, dives, flies, and occasionally needs rocket boosters.**

Each card introduces its subject in one line, then asks a direct question. Players have 30 seconds
and unlimited guesses, then get a one-line fact before trekking onward. The
scenery never stops moving: every few cards the route flows into another seeded
biome, and Rusty folds his wheels into fins, sprouts wings, or fires his
space boosters. Correct answers trigger tricks and biome celebrations; misses
stall the engine and roughen the world; a hot streak makes everything faster
and can launch the route into space.

Rusty Trivia learns two separate things:

1. **Relevance** — semantic interests learned from likes, answers, and skips.
2. **Difficulty** — Bayesian ability learned only from correctness.

The opening feed starts with familiar questions. At Balanced difficulty, getting
the first three answers right moves the next selection into the 0.36–0.61 range.
One card is preloaded, so this selection normally appears as the fifth card.
Misses ease the pace and skips do not count. After 25 answered cards the
ordinary ability model and the player's setting govern selection. Two or more
misses among the last four answered cards temporarily lower the top difficulty.

## Recommendation pipeline

```text
interests → priority vector → semantic candidates → difficulty + rating → next card
```

The production hot path is the Postgres `next_question()` function: it records
the previous interaction, updates the model, retrieves unseen candidates with
pgvector, samples a card, logs its impression, and returns it in one round trip.
The same deterministic math lives as pure synchronous TypeScript in `lib/rec/`;
`scripts/try-sql-parity.ts` checks the SQL mirror to `1e-9`.

## Stack

- Next.js App Router, React, TypeScript, plain CSS and inline SVG
- Supabase/Postgres with pgvector
- `postgres.js` for server-only SQL
- OpenAI embeddings at import time only, with an offline local-vector option

There are no runtime UI or animation dependencies. Question generation never
happens in the live app.

## Local setup

```powershell
npm install
npm run migrate
npm run questions:import -- content/questions --local-embeddings
npm run dev
```

Run the dev server from this repository’s real path, not through a Windows
directory link, so Next.js resolves its files correctly.

To refresh an existing bank, run the migration and question import above. Keep a card’s
`sourceKey` when editing its introduction, ask, answer, or difficulty. The importer
updates the existing question and its vectors in place, preserving its ID and play
history. A repeat import skips unchanged cards. New cards can use a short unique
identifier within the topic, such as `lunar-first-step`.

## Verification

```powershell
npx tsc --noEmit
npm run build
$questionFiles = Get-ChildItem content/questions/*.json | ForEach-Object FullName
npx tsx scripts/check-questions.ts $questionFiles
npx tsx scripts/try-sql-parity.ts
npx tsx scripts/try-next-question.ts
```

The offline `scripts/try-*.ts` files exercise recommendation scoring, priority,
momentum, updates, and the full loop.

## World previews

Use query parameters independently or together:

```text
/?biome=underwater&heat=0.9
/?biome=space&time=night&heat=1
/?biome=snow&season=winter&time=dawn
```

Valid biomes are `meadow`, `jungle`, `desert`, `ocean`, `underwater`, `sky`,
`space`, `snow`, and `city`. Seasons are `spring`, `summer`, `autumn`, and
`winter`; times are `dawn`, `day`, `dusk`, and `night`.
