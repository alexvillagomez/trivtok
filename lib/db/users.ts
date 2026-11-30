import "server-only";

import { PRIOR_VARIANCE } from "../rec/difficulty";
import { EMBEDDING_DIM, DEFAULT_USER_SETTINGS, type UserSettings } from "../types";
import { sql } from "./client";

// User rows: display name, per-user feed settings, and anonymous -> account linking.
// The app's canonical, stable user id is users.id. Anonymous users get a
// client-generated id (auth_id null = guest); signing in attaches the Supabase
// account to that row so the learned profile follows them.

// Difficulty is bounded away from the degenerate 0/1 targets. Exploration spans [0,1].
const TARGET_P_MIN = 0.5;
const TARGET_P_MAX = 0.9;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

// Fresh-user prior (mean 0, variance PRIOR_VARIANCE) as pgvector text — same row
// next_question() creates on a first swipe.
const ZERO = JSON.stringify(new Array(EMBEDDING_DIM).fill(0));
const PRIOR = JSON.stringify(new Array(EMBEDDING_DIM).fill(PRIOR_VARIANCE));

/** Set the display name, creating the user row (fresh-user prior) if missing. */
export async function setName(userId: string, name: string): Promise<string> {
  await sql`
    insert into users (id, name, ability_mean, ability_variance)
    values (${userId}, ${name}, ${ZERO}::vector, ${PRIOR}::vector)
    on conflict (id) do update set name = excluded.name
  `;
  return name;
}

/** Read a user's settings, falling back to defaults when the row doesn't exist yet. */
export async function getUserSettings(userId: string): Promise<UserSettings> {
  const rows = await sql<{ explore_level: number; target_p: number }[]>`
    select explore_level, target_p from users where id = ${userId}
  `;
  const row = rows[0];
  if (!row) return { ...DEFAULT_USER_SETTINGS };
  return { exploreLevel: row.explore_level, targetP: row.target_p };
}

/** Persist settings (clamped to safe ranges), creating the user row if needed. */
export async function setUserSettings(
  userId: string,
  settings: UserSettings,
): Promise<UserSettings> {
  const clean: UserSettings = {
    exploreLevel: clamp(settings.exploreLevel, 0, 1),
    targetP: clamp(settings.targetP, TARGET_P_MIN, TARGET_P_MAX),
  };
  await sql`
    insert into users (id, ability_mean, ability_variance, explore_level, target_p)
    values (${userId}, ${ZERO}::vector, ${PRIOR}::vector, ${clean.exploreLevel}, ${clean.targetP})
    on conflict (id) do update set
      explore_level = excluded.explore_level,
      target_p      = excluded.target_p
  `;
  return clean;
}

/**
 * Link an anonymous id to a Supabase Auth account; returns the CANONICAL user id
 * (and name) the client should use from now on.
 *
 * - First sign-in for this account: stamp auth_id/email onto the anonymous row,
 *   so that row *becomes* the account (nothing is lost).
 * - Account already exists (e.g. a second device): keep the account's durable
 *   profile, but re-point the anonymous device's raw logs (impressions +
 *   interactions) onto the account, then drop the throwaway anonymous row.
 * - If the account has no name but the anonymous row does, the name carries over.
 */
export async function linkAnonymousToAccount(
  anonId: string,
  authId: string,
  email: string | null,
): Promise<{ userId: string; name: string | null }> {
  return sql.begin(async (tx) => {
    const existing = await tx<{ id: string; name: string | null }[]>`
      select id, name from users where auth_id = ${authId}
    `;

    if (existing.length > 0) {
      const accountId = existing[0].id;
      let name = existing[0].name;
      if (accountId !== anonId) {
        const [anon] = await tx<{ name: string | null }[]>`select name from users where id = ${anonId}`;
        if (!name && anon?.name) name = anon.name;
        await tx`update impressions  set user_id = ${accountId} where user_id = ${anonId}`;
        await tx`update interactions set user_id = ${accountId} where user_id = ${anonId}`;
        await tx`delete from user_interests where user_id = ${anonId}`;
        await tx`delete from users where id = ${anonId}`;
      }
      await tx`update users set email = ${email}, name = ${name}, last_seen_at = now() where id = ${accountId}`;
      return { userId: accountId, name };
    }

    // First sign-in: make sure the anon row exists, then claim it for the account.
    await tx`
      insert into users (id, ability_mean, ability_variance)
      values (${anonId}, ${ZERO}::vector, ${PRIOR}::vector)
      on conflict (id) do nothing
    `;
    const [row] = await tx<{ name: string | null }[]>`
      update users
      set auth_id = ${authId}, email = ${email}, last_seen_at = now()
      where id = ${anonId}
      returning name
    `;
    return { userId: anonId, name: row?.name ?? null };
  });
}
