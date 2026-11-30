import "./loadEnv"; // must be first: loads DATABASE_URL before the client is built
import { sql } from "../lib/db/client";

type TopicDemandRow = {
  topic_id: string;
  topic_label: string;
  questions_in_bank: number | string;
  impressions: number | string;
  unique_players: number | string;
  answered: number | string;
  correct: number | string;
  accuracy: number | string | null;
  likes: number | string;
  skips: number | string;
  like_rate: number | string | null;
  avg_response_time_ms: number | string | null;
  saturation: number | string;
};

const HIGH_DEMAND_PER_QUESTION = 10;
const HIGH_SATURATION = 0.75;

const number = (value: number | string | null): number =>
  value === null ? 0 : Number(value);

const percent = (value: number | string | null): string =>
  value === null ? "—" : `${(Number(value) * 100).toFixed(1)}%`;

async function main() {
  const rows = await sql<TopicDemandRow[]>`select * from topic_demand`;

  const report = rows
    .map((row) => {
      const bank = number(row.questions_in_bank);
      const impressions = number(row.impressions);
      const demandPerQuestion = bank === 0 ? impressions : impressions / bank;
      const saturation = number(row.saturation);
      const highDemand = bank === 0 ? impressions > 0 : demandPerQuestion >= HIGH_DEMAND_PER_QUESTION;
      const highSaturation = saturation >= HIGH_SATURATION;
      const reasons = [highDemand && "demand", highSaturation && "saturation"].filter(Boolean);

      return {
        pressure: Math.max(
          demandPerQuestion / HIGH_DEMAND_PER_QUESTION,
          saturation / HIGH_SATURATION,
        ),
        flagged: reasons.length > 0,
        display: {
          Topic: row.topic_label,
          Bank: bank,
          Impressions: impressions,
          Players: number(row.unique_players),
          Answered: number(row.answered),
          Correct: number(row.correct),
          Accuracy: percent(row.accuracy),
          Likes: number(row.likes),
          Skips: number(row.skips),
          "Like rate": percent(row.like_rate),
          "Avg response": row.avg_response_time_ms === null
            ? "—"
            : `${Math.round(number(row.avg_response_time_ms))} ms`,
          Saturation: percent(row.saturation),
          "Needs more questions": reasons.length > 0 ? `YES (${reasons.join(" + ")})` : "",
        },
      };
    })
    .sort((a, b) =>
      Number(b.flagged) - Number(a.flagged)
      || b.pressure - a.pressure
      || b.display.Impressions - a.display.Impressions
      || a.display.Topic.localeCompare(b.display.Topic),
    );

  console.log(
    `Needs-more thresholds: ≥${HIGH_DEMAND_PER_QUESTION} impressions per bank question or ≥${Math.round(HIGH_SATURATION * 100)}% saturation.`,
  );
  console.table(report.map((row) => row.display));
  await sql.end();
}

main().catch(async (error) => {
  console.error(error);
  await sql.end();
  process.exitCode = 1;
});
