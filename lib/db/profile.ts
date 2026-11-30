import "server-only";

import type { ProfileData } from "../types";
import { sql } from "./client";

// Profile read model: display rows only, straight from impressions/interactions.

/** Everything the profile screen shows. A user with no row gets empty stats + isGuest. */
export async function getProfile(userId: string): Promise<ProfileData> {
  const [user] = await sql<{ name: string | null; email: string | null; is_guest: boolean }[]>`
    select name, email, auth_id is null as is_guest from users where id = ${userId}
  `;

  const [seen] = await sql<{ seen: number }[]>`
    select count(*)::int as seen from impressions where user_id = ${userId}
  `;
  const [stats] = await sql<{ answered: number; correct: number; liked: number }[]>`
    select
      count(*) filter (where answered)::int as answered,
      count(*) filter (where correct)::int  as correct,
      count(*) filter (where liked)::int    as liked
    from interactions
    where user_id = ${userId}
  `;

  const best = await sql<{ topic_id: string; label: string; answered: number; correct: number }[]>`
    select t.id as topic_id, t.label,
           count(*)::int as answered,
           count(*) filter (where i.correct)::int as correct
    from interactions i
    join questions q on q.id = i.question_id
    join topics t on t.id = q.topic_id
    where i.user_id = ${userId} and i.answered
    group by t.id, t.label
    having count(*) >= 3
    order by (count(*) filter (where i.correct))::float8 / count(*) desc, count(*) desc
    limit 5
  `;

  const fav = await sql<{ topic_id: string; label: string; plays: number; likes: number }[]>`
    select t.id as topic_id, t.label,
           count(*) filter (where i.answered)::int as plays,
           count(*) filter (where i.liked)::int    as likes
    from interactions i
    join questions q on q.id = i.question_id
    join topics t on t.id = q.topic_id
    where i.user_id = ${userId}
    group by t.id, t.label
    having count(*) filter (where i.answered) > 0 or count(*) filter (where i.liked) > 0
    order by (count(*) filter (where i.liked)) * 3 + (count(*) filter (where i.answered)) desc
    limit 5
  `;

  const answered = stats?.answered ?? 0;
  const correct = stats?.correct ?? 0;
  return {
    name: user?.name ?? null,
    email: user?.email ?? null,
    isGuest: user?.is_guest ?? true,
    lifetime: {
      seen: seen?.seen ?? 0,
      answered,
      correct,
      accuracy: answered > 0 ? correct / answered : 0,
      liked: stats?.liked ?? 0,
    },
    bestTopics: best.map((r) => ({
      topicId: r.topic_id,
      label: r.label,
      accuracy: r.correct / r.answered,
      answered: r.answered,
    })),
    favoriteTopics: fav.map((r) => ({
      topicId: r.topic_id,
      label: r.label,
      plays: r.plays,
      likes: r.likes,
    })),
  };
}
