-- TrivTok 0002 — the recommendation math, in the database.
--
-- Pure IMMUTABLE helpers over float8[] vectors. Each mirrors a lib/rec function
-- exactly and is golden-tested against it (scripts/try-sql-parity.ts). The
-- logistic approximation Φ(x)≈σ(1.702x) means everything needs only exp().
-- Keep constants mirrored with lib/rec — no config drift.

-- σ(x)                                                          [difficulty.ts sigmoid]
create or replace function rec_sigmoid(x float8)
returns float8 language sql immutable parallel safe as $$
  select 1.0 / (1.0 + exp(-x));
$$;

-- Σ a_i · b_i                                                   [vector.ts dot]
create or replace function rec_dot(a float8[], b float8[])
returns float8 language sql immutable parallel safe as $$
  select coalesce(sum(a[i] * b[i]), 0.0)
  from generate_subscripts(a, 1) as i;
$$;

-- Engagement signal r_t: like +1 · answer +0.1 · quick skip −0.5 · dislike −1   [update.ts engagementSignal]
create or replace function rec_engagement(liked boolean, answered boolean, response_ms int)
returns float8 language sql immutable parallel safe as $$
  select case
    when liked then 1.0
    when answered then 0.1
    when response_ms is not null and response_ms < 1500 then -0.5
    else -1.0
  end;
$$;

-- Confidence-moderated P(correct) = σ(1.702 · (mean·e − b) / √(β² + Σ e²·var)).   [difficulty.ts pCorrect]
create or replace function rec_pcorrect(
  mean float8[], variance float8[], e float8[], difficulty float8, beta float8 default 1.0
) returns float8 language sql immutable parallel safe as $$
  select rec_sigmoid(
    1.702 * (
      (rec_dot(mean, e) - (difficulty - 0.5) * 4)
      / sqrt(
          beta * beta
          + (select coalesce(sum(e[i] * e[i] * variance[i]), 0.0)
             from generate_subscripts(e, 1) as i)
        )
    )
  );
$$;

-- Difficulty suitability factor in (0,1]: 1 − |P − target|.      [difficulty.ts difficultyFactor]
create or replace function rec_difficulty_factor(p float8, target float8)
returns float8 language sql immutable parallel safe as $$
  select 1.0 - abs(p - target);
$$;

create or replace function rec_difficulty_factor(p float8)
returns float8 language sql immutable parallel safe as $$
  select rec_difficulty_factor(p, 0.7);
$$;

-- Bayesian ADF ability update under the logistic surrogate.      [difficulty.ts updateAbility]
--   s=mean·e−b, totVar=Σe²·var, c=√(β²+totVar), y=±1, t=y·s/c
--   v=1.702·σ(−1.702·t), w=v·(v+t)
--   mean_i += y·(e_i·var_i/c)·v ;  var_i *= 1 − (e_i²·var_i/c²)·w
create or replace function rec_update_ability(
  mean float8[], variance float8[], e float8[], difficulty float8, correct boolean,
  beta float8 default 1.0,
  out new_mean float8[], out new_variance float8[]
) language plpgsql immutable parallel safe as $$
declare
  s float8 := 0; totvar float8 := 0; c float8; y float8; t float8; v float8; w float8;
  i int; n int := array_length(e, 1);
begin
  for i in 1..n loop
    s := s + mean[i] * e[i];
    totvar := totvar + e[i] * e[i] * variance[i];
  end loop;
  s := s - (difficulty - 0.5) * 4;
  c := sqrt(beta * beta + totvar);
  y := case when correct then 1.0 else -1.0 end;
  t := (y * s) / c;
  v := 1.702 * rec_sigmoid(-1.702 * t);
  w := v * (v + t);
  new_mean := mean;
  new_variance := variance;
  for i in 1..n loop
    new_mean[i] := mean[i] + y * ((e[i] * variance[i]) / c) * v;
    new_variance[i] := variance[i] * (1.0 - ((e[i] * e[i] * variance[i]) / (c * c)) * w);
  end loop;
end;
$$;

-- Question difficulty drift from the same correctness error: b ← b − lr·(y − P),   [difficulty.ts updateDifficulty]
-- kept in 0..1. Uses the PRE-update ability (caller passes it).
create or replace function rec_update_difficulty(
  difficulty float8, mean float8[], variance float8[], e float8[], correct boolean, lr float8 default 0.02
) returns float8 language sql immutable parallel safe as $$
  select greatest(0.0, least(1.0,
    (
      ((difficulty - 0.5) * 4)
      - lr * ((case when correct then 1.0 else 0.0 end) - rec_pcorrect(mean, variance, e, difficulty, 1.0))
    ) / 4 + 0.5
  ));
$$;

-- pgvector <-> float8[] plumbing (no lib/rec counterpart).
create or replace function rec_vec_to_arr(v vector)
returns float8[] language sql immutable parallel safe as $$
  select string_to_array(trim(both '[]' from v::text), ',')::float8[];
$$;

create or replace function rec_arr_to_vec(a float8[])
returns vector language sql immutable parallel safe as $$
  select ('[' || array_to_string(a, ',') || ']')::vector;
$$;

-- L2 normalize                                                  [vector.ts normalize]
create or replace function rec_normalize(a float8[])
returns float8[] language sql immutable parallel safe as $$
  select case when n = 0 then a else (select array_agg(x / n) from unnest(a) as x) end
  from (select sqrt(coalesce(sum(x * x), 0)) as n from unnest(a) as x) s;
$$;

-- Beta-posterior like-rating shrunk toward the global mean.      [rating.ts]
create or replace function rec_like_rating(
  like_count int, dislike_count int, global_mean float8, prior float8 default 10
) returns float8 language sql immutable parallel safe as $$
  select (like_count + prior * global_mean) / (like_count + dislike_count + prior);
$$;

-- Shrunk, session-mean-centered within-interest like rate.       [priority.ts likeAdjustment]
create or replace function rec_like_adj(
  likes int, interactions int, session_mean float8, prior float8 default 5
) returns float8 language sql immutable parallel safe as $$
  select (likes + prior * session_mean) / (interactions + prior) - session_mean;
$$;

-- Momentum: time-decay toward 0, then EMA toward the engagement.   [interest.ts momentumDecay / momentumStep]
create or replace function rec_momentum_decay(
  prev float8, dt_hours float8, tau float8 default 168
) returns float8 language sql immutable parallel safe as $$
  select prev * exp(- greatest(dt_hours, 0) / tau);
$$;

create or replace function rec_momentum(
  prev float8, dt_hours float8, engagement float8, lr float8 default 0.4, tau float8 default 168
) returns float8 language sql immutable parallel safe as $$
  select d + lr * (engagement - d)
  from (select rec_momentum_decay(prev, dt_hours, tau) as d) t;
$$;

-- Fixed-weight linear readout of the per-interest features.      [priority.ts interestActivation]
--   A = strength + w_f·fresh − w_x·fatigue + w_l·likeAdj + w_m·momentum
create or replace function rec_activation(
  strength float8, fresh_raw float8, fatigue float8, like_adj float8, momentum float8,
  w_fresh float8 default 0.3, w_fatigue float8 default 0.4, w_like float8 default 0.5,
  w_momentum float8 default 3.0
) returns float8 language sql immutable parallel safe as $$
  select strength + w_fresh * fresh_raw - w_fatigue * fatigue
       + w_like * like_adj + w_momentum * momentum;
$$;

-- Adaptive exploration probability centered on the user's level.   [priority.ts exploreProbability]
create or replace function rec_explore_prob(
  skip_rate float8, like_rate float8, level float8 default 0.1,
  w_skip float8 default 0.3, w_like float8 default 0.2
) returns float8 language sql immutable parallel safe as $$
  select least(1.0, greatest(0.0,
    level + 4.0 * level * (1.0 - level) * (w_skip * skip_rate - w_like * like_rate)));
$$;

-- Weighted geometric-mean score: w_s·ln(priority) + w_d·ln(difficulty) + w_r·ln(rating).   [select.ts]
-- ln floors keep every term finite.
create or replace function rec_score(
  semantic float8, p float8, like_count int, dislike_count int, global_mean float8,
  w_s float8 default 1.0, w_d float8 default 1.0, w_r float8 default 0.3,
  target float8 default 0.7
) returns float8 language sql immutable parallel safe as $$
  select w_s * ln(greatest(1e-6, semantic))
       + w_d * ln(rec_difficulty_factor(p, target))
       + w_r * ln(greatest(1e-6, rec_like_rating(like_count, dislike_count, global_mean)));
$$;
