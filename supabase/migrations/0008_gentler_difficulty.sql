-- The opening climbs into the middle of the bank after early wins. A run of
-- misses also gives established players a chance to recover at their chosen pace.
create or replace function rec_starter_band(answered_cards int, recent_correct int, target_p float8)
returns table (minimum float8, maximum float8, effective_target float8)
language sql immutable parallel safe as $$
  with history as (
    select greatest(0, least(25, answered_cards)) as answered,
           greatest(0, least(4, answered_cards)) as window_size
  ), outcomes as (
    select *, greatest(0, least(window_size, recent_correct)) as correct from history
  ), signal as (
    select answered, least(3, greatest(0, 2 * correct - window_size))
             * greatest(0.5, least(1.4, (1 - target_p) / 0.3)) as boost,
           case when window_size = 4 and correct < 3
                then least(1.0, 1 - 0.16 * (3 - correct) + 0.7 - target_p)
                else 1.0 end as recovery_ceiling
    from outcomes
  ), ramp as (
    select *, least(25.0, answered + 3 * boost) as progress from signal
  )
  select least(0.48, 0.12 * boost) * least(1.0, (25 - answered) / 12.0),
         least(recovery_ceiling, 0.25 + 0.75 * progress / 25),
         0.85 + (least(1.0, greatest(0.0, target_p)) - 0.85) * progress / 25
  from ramp;
$$;
