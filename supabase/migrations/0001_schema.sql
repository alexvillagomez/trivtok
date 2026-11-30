-- TrivTok schema (fill-in-the-blank rebuild). Tables + pgvector 64-D / 256-D embeddings.
--
-- The app connects as the postgres role via postgres.js (bypasses RLS). RLS is
-- enabled on every table with NO policies, which closes them to the public
-- PostgREST / anon key.

create extension if not exists vector;

-- Topics ---------------------------------------------------------------------
-- Broad interests shown in onboarding. centroid = l2_normalize(avg(question
-- embeddings)); null until scripts/seed-topics.ts (or the importer) computes it.
create table topics (
  id         text primary key,          -- slug, e.g. 'sports'
  label      text not null,
  sort_order int  not null default 0,
  centroid   vector(64)
);

-- Question bank ----------------------------------------------------------------
create table questions (
  id            uuid primary key default gen_random_uuid(),
  topic_id      text not null references topics(id),
  subtopic      text,
  context       text not null,            -- one scene-setting sentence
  prompt        text not null,            -- the ask: question, or sentence with one ___
  answer        text not null,            -- canonical display answer
  aliases       text[] not null default '{}',
  fact          text not null,            -- one-sentence "cool fact"
  difficulty    real not null check (difficulty between 0 and 1),
  embedding     vector(64) not null,      -- e_i, normalized (recommendation space)
  embedding_256 vector(256),              -- near-duplicate space (Matryoshka, normalized)
  like_count    int not null default 0,
  dislike_count int not null default 0,
  created_at    timestamptz not null default now()
);
-- ANN indexes. Vectors are unit length, so inner product = cosine similarity.
create index questions_embedding_idx     on questions using hnsw (embedding vector_ip_ops);
create index questions_embedding_256_idx on questions using hnsw (embedding_256 vector_ip_ops);
create index questions_topic_idx         on questions(topic_id);
-- Re-importing the same card is a no-op.
create unique index questions_card_uniq  on questions (topic_id, md5(context || ' ' || prompt));

-- Users ----------------------------------------------------------------------------
-- Bayesian ability: a diagonal Gaussian over the 64-D ability vector.
-- auth_id null = guest (general, non-personalized feed); set = signed in.
create table users (
  id               uuid primary key,
  name             text,
  auth_id          uuid unique,
  email            text unique,
  ability_mean     vector(64) not null,
  ability_variance vector(64) not null,
  explore_level    real not null default 0.1,   -- exploration slider [0,1]
  target_p         real not null default 0.7,   -- difficulty target P(correct)
  created_at       timestamptz not null default now(),
  last_seen_at     timestamptz not null default now()
);

-- One row per semantic interest cluster ---------------------------------------------
create table user_interests (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references users(id) on delete cascade,
  centroid       vector(64) not null,
  strength       real not null default 1,
  momentum       real not null default 0,
  positive_count int  not null default 0,
  last_used_at   timestamptz not null default now()
);
create index user_interests_user_idx on user_interests(user_id);

-- Impression log: one row every time a question is SHOWN, with serving context ----------
create table impressions (
  id                  bigint generated always as identity primary key,
  user_id             uuid not null references users(id) on delete cascade,
  question_id         uuid not null references questions(id) on delete cascade,
  session_id          uuid not null,
  shown_at            timestamptz not null default now(),
  position            int  not null,            -- 0-based index within the session
  recommendation_mode text not null,            -- 'interest' | 'explore' | 'cold' | 'guest'
  is_exploration      boolean not null default false,
  primary_interest_id uuid,                     -- interest that drove p_t (null for explore/cold/guest)
  propensity          real,                     -- softmax prob of the chosen card (off-policy eval)
  difficulty_at_show  real not null,
  created_at          timestamptz not null default now()
);
create index impressions_user_idx     on impressions(user_id, shown_at);
create index impressions_session_idx  on impressions(session_id, shown_at);
create index impressions_question_idx on impressions(question_id);

-- Interaction log (outcomes) ----------------------------------------------------------
create table interactions (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references users(id) on delete cascade,
  question_id   uuid not null references questions(id) on delete cascade,
  impression_id bigint references impressions(id) on delete set null,
  session_id    uuid not null,
  outcome       text check (outcome in ('correct', 'revealed', 'timeout', 'gave_up')),  -- null = skipped
  answered      boolean not null,
  correct       boolean,                        -- null when not answered
  attempts      int not null default 0,         -- typed guesses submitted
  liked         boolean not null default false,
  disliked      boolean not null default false,
  skipped       boolean not null default false,
  response_time int,                            -- ms
  created_at    timestamptz not null default now()
);
create index interactions_user_idx       on interactions(user_id, created_at);
create index interactions_impression_idx on interactions(impression_id);

-- User-submitted question reports ----------------------------------------------------
create table question_reports (
  id          bigint generated always as identity primary key,
  question_id uuid not null references questions(id) on delete cascade,
  user_id     uuid,
  session_id  uuid,
  reason      text not null check (reason in ('should_count', 'wrong_answer', 'unclear', 'offensive', 'other')),
  detail      text,
  guesses     text[] not null default '{}',     -- what the player typed (for should_count triage)
  created_at  timestamptz not null default now()
);
create index question_reports_question_idx on question_reports(question_id);
create index question_reports_created_idx  on question_reports(created_at);

-- Lock the tables to the public API (no policies = no anon/authenticated access).
alter table topics           enable row level security;
alter table questions        enable row level security;
alter table users            enable row level security;
alter table user_interests   enable row level security;
alter table impressions      enable row level security;
alter table interactions     enable row level security;
alter table question_reports enable row level security;
