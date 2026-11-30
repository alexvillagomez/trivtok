"use client";

import { useEffect, useState } from "react";
import { dayPhaseFor, seasonFor, type DayPhase, type Season } from "@/lib/world";

export type WorldClock = { now: Date; season: Season; phase: DayPhase };

const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];
const PHASES: DayPhase[] = ["dawn", "day", "dusk", "night"];
const PHASE_HOUR: Record<DayPhase, number> = { dawn: 6.5, day: 12, dusk: 18.5, night: 23 };

/**
 * The real-world clock that drives the background: the season follows the
 * calendar and the sky follows local time. Re-reads every minute.
 *
 * Preview overrides (handy for screenshots): ?season=winter&time=night
 */
export function useWorldClock(): WorldClock | null {
  const [clock, setClock] = useState<WorldClock | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const seasonParam = params.get("season") as Season | null;
    const timeParam = params.get("time") as DayPhase | null;

    const read = () => {
      let now = new Date();
      if (timeParam && PHASES.includes(timeParam)) {
        now = new Date(now);
        const h = PHASE_HOUR[timeParam];
        now.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0);
      }
      const season = seasonParam && SEASONS.includes(seasonParam) ? seasonParam : seasonFor(now);
      setClock({ now, season, phase: dayPhaseFor(now) });
    };

    read();
    const id = window.setInterval(read, 60_000);
    return () => window.clearInterval(id);
  }, []);

  return clock;
}
