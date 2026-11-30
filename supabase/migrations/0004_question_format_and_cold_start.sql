-- TrivTrek 0004: one self-contained question field plus the new-player
-- difficulty ramp. Existing migrations remain immutable; this migration moves
-- live rows forward before recreating next_question with its new return type.

drop function if exists next_question(uuid, uuid, uuid, bigint, text, integer, boolean, integer, uuid[]);
drop index if exists questions_card_uniq;

alter table questions add column question text;
update questions set question = trim(context || ' ' || prompt);
alter table questions alter column question set not null;
alter table questions drop column context;
alter table questions drop column prompt;
create unique index questions_card_uniq on questions (topic_id, md5(question));

-- Keep constants mirrored with lib/rec/coldStart.ts.
create or replace function rec_effective_target_p(
  target_p float8, answered_cards int, start_p float8 default 0.85, ramp_cards int default 25
) returns float8 language sql immutable parallel safe as $$
  select start_p + (least(1.0, greatest(0.0, answered_cards::float8 / ramp_cards))) * (least(1.0, greatest(0.0, target_p)) - start_p);
$$;
-- TrivTrek 0004: the whole per-swipe pipeline, in ONE round-trip.
--
-- next_question() records the just-finished card (interest + ability + difficulty
-- updates + interaction log), builds the priority vector, retrieves + scores +
-- samples the next card, logs the impression, and returns the card fields.
-- Questions are tiny text, so the card (including answer/aliases/fact; the client
-- judges typed guesses on-device) is all that ever leaves the DB; state and
-- embeddings never egress.
--
-- The deterministic math lives in 0002 (golden-tested against lib/rec); the
-- stochastic steps use the Gumbel-max trick: argmax(score/tau - ln(-ln(U))) is an
-- exact softmax(score/tau) sample. Constants below mirror lib/rec (no config drift).
--
-- Modes:
--   guest    users.auth_id is null: the general, non-personalized mix; p_t is the
--            embedding of one uniformly random question. Interest/ability/difficulty
--            learning still runs, so a sign-in hands over an already-learned profile.
--   cold     signed in, no interests yet: novelty-biased random direction.
--   explore  signed in, exploration roll fired: novelty-biased random direction.
--   interest signed in: sample a primary interest, blend secondaries.
--
-- Outcome semantics: answered = (p_outcome is not null); correct = (p_outcome = 'correct').

create or replace function next_question(
  p_user        uuid,
  p_session     uuid,
  p_answered    uuid    default null,  -- card just completed; NULL = open session
  p_impression  bigint  default null,  -- impression being answered (join key)
  p_outcome     text    default null,  -- correct|revealed|timeout|gave_up; NULL = skipped / opening
  p_attempts    int     default 0,     -- typed guesses submitted
  p_liked       boolean default false,
  p_response_ms int     default null,
  p_exclude     uuid[]  default '{}'
) returns table (
  question_id uuid, topic_id text, topic_label text, question text,
  answer text, aliases text[], fact text, difficulty real,
  impression_id bigint, mode text, interest_count int
) language plpgsql as $$
#variable_conflict use_column
declare
  -- tuned constants, mirrored from lib/rec DEFAULT_PARAMS / interest.ts / select.ts
  c_spawn_sim   float8 := 0.5;  c_strength_lr float8 := 0.3;  c_centroid_lr float8 := 0.1;
  c_fresh_w     float8 := 0.3;  c_fresh_hours float8 := 24;   c_tau_primary float8 := 1.0;
  c_fatigue_w   float8 := 0.4;  c_like_w      float8 := 0.5;  c_like_prior  float8 := 5;
  c_mom_lr      float8 := 0.4;  c_mom_tau     float8 := 168;  c_mom_w       float8 := 3.0;
  c_alpha       float8 := 0.2;  c_top_sec     int    := 3;
  c_expl_skip_w float8 := 0.3;  c_expl_like_w float8 := 0.2;
  c_k           int    := 150;  c_tau_select  float8 := 1.5;

  -- per-user settings, read from the users row below
  v_explore_level float8;  v_target_p float8;  v_effective_target_p float8;  v_guest boolean;
  v_answered_count int;

  v_e        float8[];  v_qdiff  float8;
  v_answered boolean;   v_correct boolean;  v_eng float8;
  v_mean float8[];  v_var float8[];
  v_has_int boolean;  v_near_id uuid;  v_near_sim float8;  v_near_c float8[];  v_near_str float8;  v_near_pc int;
  v_strong boolean;
  v_mode text;  v_primary uuid;  v_primary_c float8[];  v_pt float8[];  v_ptvec vector;
  v_position int;  v_like_rate float8;  v_skip_rate float8;
  v_qid uuid;  v_qd real;  v_prop float8;  v_imp bigint;
  v_sec record;  d int;
begin
  -- 0. ensure the user row exists. Fresh-user prior variance is 5.0: high
  --    uncertainty means easier questions early and fast ability convergence.
  insert into users (id, ability_mean, ability_variance)
  values (p_user, rec_arr_to_vec(array_fill(0.0, array[64])), rec_arr_to_vec(array_fill(5.0, array[64])))
  on conflict (id) do update set last_seen_at = now();

  -- 1. record the just-finished card (skipped when opening a session)
  if p_answered is not null then
    select rec_vec_to_arr(q.embedding), q.difficulty
      into v_e, v_qdiff
    from questions q where q.id = p_answered for update;

    v_answered := p_outcome is not null;
    v_correct  := case when v_answered then p_outcome = 'correct' else null end;
    v_eng      := rec_engagement(p_liked, v_answered, p_response_ms);

    -- 1a. interest update from engagement (nearest / spawn / centroid nudge / momentum)
    v_has_int := exists (select 1 from user_interests where user_id = p_user);
    if v_has_int then
      select ui.id, rec_dot(rec_vec_to_arr(ui.centroid), v_e), rec_vec_to_arr(ui.centroid), ui.strength, ui.positive_count
        into v_near_id, v_near_sim, v_near_c, v_near_str, v_near_pc
      from user_interests ui where ui.user_id = p_user
      order by rec_dot(rec_vec_to_arr(ui.centroid), v_e) desc limit 1;
    end if;
    v_strong := v_eng >= 1.0;

    if v_strong and (not v_has_int or v_near_sim < c_spawn_sim) then
      -- fresh cluster: seed momentum from this like via rec_momentum(0, 0, e)
      insert into user_interests (id, user_id, centroid, strength, momentum, positive_count, last_used_at)
      values (gen_random_uuid(), p_user, rec_arr_to_vec(rec_normalize(v_e)), 1.0,
              rec_momentum(0, 0, v_eng, c_mom_lr, c_mom_tau), 1, now());
    elsif v_has_int then
      -- momentum: decay by idle hours (old last_used_at, read pre-update) then EMA
      -- toward v_eng. RHS sees the row's pre-update columns, so last_used_at below
      -- is the OLD timestamp even though we overwrite it in the same statement.
      update user_interests set
        strength = greatest(0, v_near_str + c_strength_lr * v_eng),
        momentum = rec_momentum(momentum, extract(epoch from now() - last_used_at) / 3600,
                                v_eng, c_mom_lr, c_mom_tau),
        centroid = case when v_strong
                        then rec_arr_to_vec(rec_normalize(
                               (select array_agg((1 - c_centroid_lr) * v_near_c[i] + c_centroid_lr * v_e[i])
                                from generate_subscripts(v_e, 1) i)))
                        else centroid end,
        positive_count = v_near_pc + case when v_eng > 0 then 1 else 0 end,
        last_used_at = now()
      where id = v_near_id;
    end if;

    -- 1b. ability + difficulty from correctness error (only when answered)
    if v_answered then
      select rec_vec_to_arr(u.ability_mean), rec_vec_to_arr(u.ability_variance)
        into v_mean, v_var from users u where u.id = p_user for update;
      update users set
        ability_mean = rec_arr_to_vec((rec_update_ability(v_mean, v_var, v_e, v_qdiff, v_correct)).new_mean),
        ability_variance = rec_arr_to_vec((rec_update_ability(v_mean, v_var, v_e, v_qdiff, v_correct)).new_variance)
      where id = p_user;
      update questions set difficulty = rec_update_difficulty(v_qdiff, v_mean, v_var, v_e, v_correct)
      where id = p_answered;
    end if;

    update questions set
      like_count = like_count + case when p_liked then 1 else 0 end,
      dislike_count = dislike_count + case when (not p_liked and not v_answered and coalesce(p_response_ms, 0) >= 1500) then 1 else 0 end
    where id = p_answered;

    insert into interactions (
      user_id, question_id, impression_id, session_id, outcome, answered, correct, attempts,
      liked, disliked, skipped, response_time
    ) values (
      p_user, p_answered, p_impression, p_session, p_outcome, v_answered, v_correct, coalesce(p_attempts, 0),
      p_liked,
      (not p_liked and not v_answered and coalesce(p_response_ms, 0) >= 1500),
      (not p_liked and not v_answered and coalesce(p_response_ms, 0) < 1500),
      coalesce(p_response_ms, 0)
    );
  end if;

  -- 2. load current ability + interest count + the user's settings
  select rec_vec_to_arr(u.ability_mean), rec_vec_to_arr(u.ability_variance),
         u.explore_level, u.target_p, u.auth_id is null
    into v_mean, v_var, v_explore_level, v_target_p, v_guest
  from users u where u.id = p_user;
  select count(*) into interest_count from user_interests ui where ui.user_id = p_user;
  select count(*) into v_answered_count from interactions x where x.user_id = p_user and x.answered;
  v_effective_target_p := rec_effective_target_p(v_target_p, v_answered_count);

  -- 2b. session engagement rates (over ALL interactions this session) drive the
  --     adaptive exploration roll and center the per-interest like feature.
  select
    coalesce(count(x.id) filter (where x.liked)::float8   / nullif(count(x.id), 0), 0),
    coalesce(count(x.id) filter (where x.skipped)::float8 / nullif(count(x.id), 0), 0)
    into v_like_rate, v_skip_rate
  from impressions i left join interactions x on x.impression_id = i.id
  where i.session_id = p_session;

  -- 3. priority vector p_t
  if v_guest then
    v_mode := 'guest';
  elsif interest_count = 0 then
    v_mode := 'cold';
  elsif random() < rec_explore_prob(v_skip_rate, v_like_rate,
                     v_explore_level, c_expl_skip_w, c_expl_like_w) then
    v_mode := 'explore';
  else
    v_mode := 'interest';
  end if;

  if v_mode = 'guest' then
    -- general mix: one uniformly random question's embedding is the direction
    select q.embedding into v_ptvec from questions q order by random() limit 1;
  elsif v_mode = 'interest' then
    -- Gumbel-max sample of the primary over the widened activation
    -- A_j = strength + w_f*freshRaw - w_x*fatigue + w_l*likeAdj + w_m*momentum.
    -- momentum is the stored trace decayed by idle hours (same window freshness
    -- uses), so a topic worn out and then left dormant recovers over roughly tau.
    -- One extra scan: this session's impressions joined to interactions, grouped by
    -- primary_interest_id gives picks (fatigue) and likes/interactions (likeAdj).
    -- U is guarded into [1e-12, 1-1e-12] so both logarithms stay finite.
    select s.id, rec_vec_to_arr(s.centroid) into v_primary, v_primary_c
    from (
      with sess as (
        select i.primary_interest_id                  as iid,
               count(distinct i.id)                   as picks,
               count(x.id) filter (where x.liked)     as likes,
               count(x.id)                            as interactions
        from impressions i
        left join interactions x on x.impression_id = i.id
        where i.session_id = p_session and i.primary_interest_id is not null
        group by i.primary_interest_id
      ),
      tot as (select coalesce(sum(picks), 0) as total_picks from sess)
      select ui.id, ui.centroid,
        rec_activation(
          ui.strength,
          least(greatest(extract(epoch from now() - ui.last_used_at) / 3600, 0) / c_fresh_hours, 1),
          case when tot.total_picks = 0 then 0
               else coalesce(s.picks, 0)::float8 / tot.total_picks end,
          rec_like_adj(coalesce(s.likes, 0)::int, coalesce(s.interactions, 0)::int, v_like_rate, c_like_prior),
          rec_momentum_decay(ui.momentum, extract(epoch from now() - ui.last_used_at) / 3600, c_mom_tau),
          c_fresh_w, c_fatigue_w, c_like_w, c_mom_w
        ) as a
      from user_interests ui
      cross join tot
      left join sess s on s.iid = ui.id
      where ui.user_id = p_user
    ) s
    order by s.a / c_tau_primary - ln(-ln(random() * (1 - 2e-12) + 1e-12)) desc limit 1;

    -- blend top secondaries: p_t = normalize(primary + alpha * sum((B_j/sum(B)) * c_j))
    v_pt := v_primary_c;
    for v_sec in
      select rec_vec_to_arr(ui.centroid) as c,
             greatest(0, rec_dot(rec_vec_to_arr(ui.centroid), v_primary_c)) * ui.strength as b
      from user_interests ui where ui.user_id = p_user and ui.id <> v_primary
      order by b desc limit c_top_sec
    loop
      if v_sec.b > 0 then
        -- accumulate alpha*B*c now; the final normalize absorbs the 1/sum(B) scaling
        for d in 1..64 loop v_pt[d] := v_pt[d] + c_alpha * v_sec.b * v_sec.c[d]; end loop;
      end if;
    end loop;
    v_ptvec := rec_arr_to_vec(rec_normalize(v_pt));
  else
    -- cold / explore: pick a direction biased toward novelty (far from interests)
    -- U is guarded into [1e-12, 1-1e-12] so both logarithms stay finite.
    select dd.embedding into v_ptvec
    from (
      select q.embedding,
        coalesce(1 - (select max(rec_dot(rec_vec_to_arr(ui.centroid), rec_vec_to_arr(q.embedding)))
                      from user_interests ui where ui.user_id = p_user), 1) as nov
      from questions q
      order by random() limit 24
    ) dd
    order by dd.nov / 0.5 - ln(-ln(random() * (1 - 2e-12) + 1e-12)) desc limit 1;
  end if;

  -- 4. position within the session (for the impression log)
  select count(*) into v_position from impressions i where i.session_id = p_session;

  -- 5. retrieve + score + Gumbel-max sample, excluding seen + queued ids.
  --    rec_score uses the user's target_p so the difficulty setting steers which
  --    P(correct) counts as "ideal" (higher target = easier questions surface).
  select pick.id, pick.difficulty, pick.propensity
    into v_qid, v_qd, v_prop
  from (
    with cand as (
      select q.id, q.difficulty, q.embedding, q.like_count, q.dislike_count,
             -(q.embedding <#> v_ptvec) as semantic
      from questions q
      where q.id <> all(coalesce(p_exclude, '{}'::uuid[]))
        and (p_answered is null or q.id <> p_answered)
        and not exists (select 1 from impressions i where i.user_id = p_user and i.question_id = q.id)
      order by q.embedding <#> v_ptvec
      limit c_k
    ),
    gm as (
      select case when sum(like_count + dislike_count) = 0 then 0.5
                  else sum(like_count)::float8 / sum(like_count + dislike_count) end as global_mean
      from cand
    ),
    scored as (
      select c.id, c.difficulty,
             rec_score(greatest(1e-6, c.semantic),
                       rec_pcorrect(v_mean, v_var, rec_vec_to_arr(c.embedding), c.difficulty::float8, 1.0),
                       c.like_count, c.dislike_count, gm.global_mean, 1.0, 1.0, 0.3, v_effective_target_p) as score
      from cand c, gm
    ),
    normd as (
      select sc.*, exp((sc.score - max(sc.score) over ()) / c_tau_select) as w from scored sc
    )
    -- Gumbel-max sample; U is guarded into [1e-12, 1-1e-12] so both logarithms stay finite.
    select n.id, n.difficulty,
           n.w / nullif(sum(n.w) over (), 0) as propensity,
           n.score / c_tau_select - ln(-ln(random() * (1 - 2e-12) + 1e-12)) as gkey
    from normd n
    order by gkey desc limit 1
  ) pick;

  -- fallback #1: the K-window emptied out but unseen questions remain elsewhere;
  -- serve the nearest UNSEEN across the whole bank.
  if v_qid is null then
    select q.id, q.difficulty, null::float8
      into v_qid, v_qd, v_prop
    from questions q
    where (p_answered is null or q.id <> p_answered)
      and q.id <> all(coalesce(p_exclude, '{}'::uuid[]))
      and not exists (select 1 from impressions i where i.user_id = p_user and i.question_id = q.id)
    order by q.embedding <#> v_ptvec limit 1;
  end if;

  -- fallback #2 (recycle): only when EVERY question has been seen.
  if v_qid is null then
    select q.id, q.difficulty, null::float8
      into v_qid, v_qd, v_prop
    from questions q
    where (p_answered is null or q.id <> p_answered)
      and q.id <> all(coalesce(p_exclude, '{}'::uuid[]))
    order by q.embedding <#> v_ptvec limit 1;
  end if;

  if v_qid is null then
    raise exception 'No questions are available';
  end if;

  -- 6. log the impression and return the card
  insert into impressions (
    user_id, question_id, session_id, position, recommendation_mode,
    is_exploration, primary_interest_id, propensity, difficulty_at_show
  ) values (
    p_user, v_qid, p_session, v_position, v_mode,
    v_mode = 'explore', v_primary, v_prop, v_qd
  ) returning id into v_imp;

  -- OUT params are assigned last (their names clash with table columns above).
  select q.topic_id, t.label, q.question, q.answer, q.aliases, q.fact, q.difficulty
    into topic_id, topic_label, question, answer, aliases, fact, difficulty
  from questions q join topics t on t.id = q.topic_id
  where q.id = v_qid;
  question_id := v_qid; impression_id := v_imp; mode := v_mode;
  return next;
end;
$$;

-- Keep filtered ANN scans pulling past ef_search so UNSEEN cards are found instead
-- of starving into the seen-recycling fallback (needs pgvector >= 0.8; swallowed
-- when the role may not set it).
do $$
begin
  alter function next_question(uuid, uuid, uuid, bigint, text, integer, boolean, integer, uuid[])
    set hnsw.iterative_scan = relaxed_order;
exception
  when insufficient_privilege then
    raise notice 'skipping hnsw.iterative_scan (insufficient privilege); retrieval relies on the unseen-scan fallback';
end $$;
