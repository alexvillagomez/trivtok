-- Topic-level demand signals for deciding where the question bank needs depth.
-- Aggregates are kept in separate CTEs so repeated impressions and interactions
-- cannot multiply one another through a fan-out join.
create or replace view topic_demand as
with bank as (
  select q.topic_id, count(*)::bigint as questions_in_bank
  from questions q
  group by q.topic_id
),
impression_stats as (
  select
    q.topic_id,
    count(*)::bigint as impressions,
    count(distinct i.user_id)::bigint as unique_players
  from impressions i
  join questions q on q.id = i.question_id
  group by q.topic_id
),
interaction_stats as (
  select
    q.topic_id,
    count(*) filter (where x.answered)::bigint as answered,
    count(*) filter (where x.correct is true)::bigint as correct,
    count(*) filter (where x.liked)::bigint as likes,
    count(*) filter (where x.outcome is null)::bigint as skips,
    count(*)::bigint as interactions,
    avg(x.response_time)::double precision as avg_response_time_ms
  from interactions x
  join questions q on q.id = x.question_id
  group by q.topic_id
),
player_seen as (
  select
    q.topic_id,
    i.user_id,
    count(distinct i.question_id)::bigint as questions_seen
  from impressions i
  join questions q on q.id = i.question_id
  group by q.topic_id, i.user_id
),
most_active as (
  select ps.topic_id, max(ps.questions_seen)::bigint as questions_seen
  from player_seen ps
  group by ps.topic_id
)
select
  t.id as topic_id,
  t.label as topic_label,
  coalesce(b.questions_in_bank, 0)::bigint as questions_in_bank,
  coalesce(i.impressions, 0)::bigint as impressions,
  coalesce(i.unique_players, 0)::bigint as unique_players,
  coalesce(x.answered, 0)::bigint as answered,
  coalesce(x.correct, 0)::bigint as correct,
  case
    when coalesce(x.answered, 0) = 0 then null
    else x.correct::double precision / x.answered
  end as accuracy,
  coalesce(x.likes, 0)::bigint as likes,
  coalesce(x.skips, 0)::bigint as skips,
  case
    when coalesce(x.interactions, 0) = 0 then null
    else x.likes::double precision / x.interactions
  end as like_rate,
  x.avg_response_time_ms,
  case
    when coalesce(b.questions_in_bank, 0) = 0 then 0::double precision
    else coalesce(m.questions_seen, 0)::double precision / b.questions_in_bank
  end as saturation
from topics t
left join bank b on b.topic_id = t.id
left join impression_stats i on i.topic_id = t.id
left join interaction_stats x on x.topic_id = t.id
left join most_active m on m.topic_id = t.id;

comment on view topic_demand is
  'Per-topic bank size, engagement, and max-player distinct-question saturation for content planning.';
