import { INITIAL_STRENGTH } from "../rec/interest";
import { PRIOR_VARIANCE } from "../rec/difficulty";
import { EMBEDDING_DIM, type PublicTopic } from "../types";
import { sql } from "./client";

// Topics: the onboarding picker, starting interests, and centroid maintenance.
// NO `server-only` import: scripts (insert-questions, seed-topics) use this file.
// Centroids never leave this layer — the picker gets display fields only.

export type TopicSeed = { id: string; label: string; sortOrder: number };

/** Topics that have a centroid (i.e. have questions), for the onboarding picker. */
export async function listTopics(): Promise<PublicTopic[]> {
  const rows = await sql<{ id: string; label: string; sort_order: number }[]>`
    select id, label, sort_order
    from topics
    where centroid is not null
    order by sort_order asc, label asc
  `;
  return rows.map((r) => ({ id: r.id, label: r.label, sortOrder: r.sort_order }));
}

/** Insert/update topics (id, label, sort order). Leaves centroids untouched. */
export async function upsertTopics(topics: TopicSeed[]): Promise<void> {
  for (const t of topics) {
    await sql`
      insert into topics (id, label, sort_order)
      values (${t.id}, ${t.label}, ${t.sortOrder})
      on conflict (id) do update set label = excluded.label, sort_order = excluded.sort_order
    `;
  }
}

/**
 * centroid = l2_normalize(avg(question embeddings)) for every topic that has
 * questions. Idempotent. Returns how many topics were updated.
 */
export async function recomputeCentroids(): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    update topics t set centroid = l2_normalize(c.avg_emb)
    from (
      select topic_id, avg(embedding) as avg_emb from questions group by topic_id
    ) c
    where c.topic_id = t.id
    returning t.id
  `;
  return rows.length;
}

/**
 * Seed a user's STARTING interests from the topics they picked: one
 * user_interests row per topic with a centroid, strength INITIAL_STRENGTH. Ensures
 * the user row exists first (fresh-user prior). Idempotent: topics already covered
 * by an interest of this user (cosine > 0.5) are skipped. Returns rows inserted.
 */
export async function setStartingInterests(userId: string, topicIds: string[]): Promise<number> {
  if (topicIds.length === 0) return 0;
  const zero = JSON.stringify(new Array(EMBEDDING_DIM).fill(0));
  const prior = JSON.stringify(new Array(EMBEDDING_DIM).fill(PRIOR_VARIANCE));

  return sql.begin(async (tx) => {
    await tx`
      insert into users (id, ability_mean, ability_variance)
      values (${userId}, ${zero}::vector, ${prior}::vector)
      on conflict (id) do nothing
    `;
    // <#> is negative inner product, so "closer than 0.5" is <#> < -0.5.
    const inserted = await tx<{ id: string }[]>`
      insert into user_interests (user_id, centroid, strength)
      select ${userId}, t.centroid, ${INITIAL_STRENGTH}
      from topics t
      where t.id in ${tx(topicIds)}
        and t.centroid is not null
        and not exists (
          select 1 from user_interests ui
          where ui.user_id = ${userId}
            and (ui.centroid <#> t.centroid) < -0.5
        )
      returning id
    `;
    return inserted.length;
  });
}
