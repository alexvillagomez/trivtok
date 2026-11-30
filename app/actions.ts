"use server";

import { recordAndNext, startFeed } from "@/lib/db/feed";
import { insertQuestionReport } from "@/lib/db/reports";
import { listTopics, setStartingInterests } from "@/lib/db/topics";
import { getProfile as loadProfile } from "@/lib/db/profile";
import { getUserSettings, linkAnonymousToAccount, setName, setUserSettings } from "@/lib/db/users";
import { verifyAccessToken } from "@/lib/supabase/server";
import type {
  FeedCard,
  InteractionInput,
  Outcome,
  ProfileData,
  PublicTopic,
  ReportReason,
  Result,
  UserSettings,
} from "@/lib/types";

// Server actions: the only door from the browser to the DB. Every input is
// validated here; errors are logged and returned as friendly { ok: false } results.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOPIC_ID = /^[a-z0-9-]{1,40}$/;
const OUTCOMES: readonly string[] = ["correct", "revealed", "timeout", "gave_up"] satisfies Outcome[];
const REASONS: readonly string[] = [
  "should_count",
  "wrong_answer",
  "unclear",
  "offensive",
  "other",
] satisfies ReportReason[];
const MAX_DETAIL = 500;
const MAX_GUESSES = 10;
const MAX_GUESS_LEN = 60;
const MAX_EXCLUDE = 50;

const isUuid = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

// --- feed -----------------------------------------------------------------

/** Open a feed session and get (and log) the first card. */
export async function beginFeed(
  userId: string,
  sessionId: string,
  excludeIds: string[] = [],
): Promise<Result<{ card: FeedCard }>> {
  if (!isUuid(userId) || !isUuid(sessionId)) return { ok: false, error: "Invalid session" };
  const exclude = Array.isArray(excludeIds) ? excludeIds.filter(isUuid).slice(0, MAX_EXCLUDE) : [];
  try {
    return { ok: true, card: await startFeed(userId, sessionId, exclude) };
  } catch (error) {
    console.error("beginFeed failed", error);
    return { ok: false, error: "Could not start the feed" };
  }
}

/** Record how the finished card ended and get the next card. */
export async function submitInteraction(
  input: InteractionInput,
): Promise<Result<{ card: FeedCard }>> {
  const valid =
    !!input &&
    isUuid(input.userId) &&
    isUuid(input.sessionId) &&
    isUuid(input.questionId) &&
    (input.impressionId === null || (typeof input.impressionId === "string" && /^\d{1,18}$/.test(input.impressionId))) &&
    (input.outcome === null || OUTCOMES.includes(input.outcome)) &&
    Number.isInteger(input.attempts) &&
    input.attempts >= 0 &&
    input.attempts <= 50 &&
    typeof input.liked === "boolean" &&
    typeof input.responseTimeMs === "number" &&
    Number.isFinite(input.responseTimeMs) &&
    input.responseTimeMs >= 0;
  if (!valid) return { ok: false, error: "Invalid interaction" };

  const excludeIds = Array.isArray(input.excludeIds)
    ? input.excludeIds.filter(isUuid).slice(0, MAX_EXCLUDE)
    : [];
  try {
    return { ok: true, card: await recordAndNext({ ...input, excludeIds }) };
  } catch (error) {
    console.error("submitInteraction failed", error);
    return { ok: false, error: "Could not save your answer" };
  }
}

// --- topics, name, interests, profile -----------------------------------------

/** The broad interests for the onboarding picker (display fields only). [] on error. */
export async function getTopics(): Promise<PublicTopic[]> {
  try {
    return await listTopics();
  } catch (error) {
    console.error("getTopics failed", error);
    return [];
  }
}

/** Save the display name: trimmed, spaces collapsed, control chars stripped, 1–24 chars. */
export async function saveName(userId: string, name: string): Promise<Result<{ name: string }>> {
  if (!isUuid(userId)) return { ok: false, error: "Invalid id" };
  if (typeof name !== "string") return { ok: false, error: "Invalid name" };
  const clean = name
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length < 1 || clean.length > 24) {
    return { ok: false, error: "Names are 1 to 24 characters" };
  }
  try {
    return { ok: true, name: await setName(userId, clean) };
  } catch (error) {
    console.error("saveName failed", error);
    return { ok: false, error: "Could not save your name" };
  }
}

/** Seed the user's starting interests from the topics they picked. */
export async function saveInterests(
  userId: string,
  topicIds: string[],
): Promise<Result<{ inserted: number }>> {
  if (!isUuid(userId)) return { ok: false, error: "Invalid id" };
  if (!Array.isArray(topicIds)) return { ok: false, error: "Invalid selection" };
  const ids = Array.from(new Set(topicIds.filter((id) => typeof id === "string" && TOPIC_ID.test(id))));
  if (ids.length === 0) return { ok: false, error: "Pick at least one interest" };
  try {
    return { ok: true, inserted: await setStartingInterests(userId, ids) };
  } catch (error) {
    console.error("saveInterests failed", error);
    return { ok: false, error: "Could not save your interests" };
  }
}

/** Everything the profile screen shows (display rows only). */
export async function getProfile(userId: string): Promise<Result<{ profile: ProfileData }>> {
  if (!isUuid(userId)) return { ok: false, error: "Invalid id" };
  try {
    return { ok: true, profile: await loadProfile(userId) };
  } catch (error) {
    console.error("getProfile failed", error);
    return { ok: false, error: "Could not load your profile" };
  }
}

// --- settings ---------------------------------------------------------------------

/** Read the user's feed settings (exploration level, difficulty target). */
export async function getSettings(userId: string): Promise<Result<{ settings: UserSettings }>> {
  if (!isUuid(userId)) return { ok: false, error: "Invalid id" };
  try {
    return { ok: true, settings: await getUserSettings(userId) };
  } catch (error) {
    console.error("getSettings failed", error);
    return { ok: false, error: "Could not load your settings" };
  }
}

/** Persist settings. Validated here, re-clamped in the DB layer. */
export async function saveSettings(
  userId: string,
  settings: UserSettings,
): Promise<Result<{ settings: UserSettings }>> {
  if (!isUuid(userId)) return { ok: false, error: "Invalid id" };
  const exploreLevel = Number(settings?.exploreLevel);
  const targetP = Number(settings?.targetP);
  if (!Number.isFinite(exploreLevel) || !Number.isFinite(targetP)) {
    return { ok: false, error: "Invalid settings" };
  }
  try {
    return { ok: true, settings: await setUserSettings(userId, { exploreLevel, targetP }) };
  } catch (error) {
    console.error("saveSettings failed", error);
    return { ok: false, error: "Could not save your settings" };
  }
}

// --- accounts ---------------------------------------------------------------------

/**
 * Link the current anonymous id to a signed-in Supabase account and return the
 * canonical user id (and name) the client should use going forward. The access
 * token is verified server-side before any data is touched.
 */
export async function linkAccount(
  anonId: string,
  accessToken: string,
): Promise<Result<{ userId: string; name: string | null }>> {
  if (!isUuid(anonId)) return { ok: false, error: "Invalid id" };
  if (typeof accessToken !== "string" || accessToken.length < 10) {
    return { ok: false, error: "Missing access token" };
  }
  try {
    const authed = await verifyAccessToken(accessToken);
    if (!authed) return { ok: false, error: "Not authenticated" };
    const linked = await linkAnonymousToAccount(anonId, authed.id, authed.email);
    return { ok: true, userId: linked.userId, name: linked.name };
  } catch (error) {
    console.error("linkAccount failed", error);
    return { ok: false, error: "Could not link your account" };
  }
}

// --- reports ----------------------------------------------------------------------

/**
 * Flag a card the player thinks is broken (a fair answer was rejected, a wrong
 * key, unclear, offensive). A triage signal for a human; it does not remove the
 * card from the feed.
 */
export async function reportQuestion(input: {
  questionId: string;
  userId: string | null;
  sessionId: string | null;
  reason: ReportReason;
  detail?: string | null;
  guesses?: string[];
}): Promise<Result<{}>> {
  if (!input || !isUuid(input.questionId)) return { ok: false, error: "Invalid question" };
  if (!REASONS.includes(input.reason)) return { ok: false, error: "Invalid reason" };
  const userId = isUuid(input.userId) ? input.userId : null;
  const sessionId = isUuid(input.sessionId) ? input.sessionId : null;

  let detail: string | null = null;
  if (typeof input.detail === "string" && input.detail.trim()) {
    if (input.detail.length > MAX_DETAIL) return { ok: false, error: "That note is too long" };
    detail = input.detail.trim();
  }

  const rawGuesses = input.guesses ?? [];
  if (
    !Array.isArray(rawGuesses) ||
    rawGuesses.length > MAX_GUESSES ||
    rawGuesses.some((g) => typeof g !== "string" || g.length > MAX_GUESS_LEN)
  ) {
    return { ok: false, error: "Invalid guesses" };
  }

  try {
    await insertQuestionReport({
      questionId: input.questionId,
      userId,
      sessionId,
      reason: input.reason,
      detail,
      guesses: rawGuesses,
    });
    return { ok: true };
  } catch (error) {
    console.error("reportQuestion failed", error);
    return { ok: false, error: "Could not submit your report" };
  }
}
