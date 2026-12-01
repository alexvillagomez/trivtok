// Core domain types for TrivTrek — shared by the rec engine (lib/rec), the DB
// layer (lib/db), the server actions (app/actions.ts) and the UI.
//
// Hard boundary: anything named Public* (and the action payload types below) is
// what may cross to the browser. Embeddings, centroids, ability vectors and
// like/dislike counts stay on the server.

/** Length of every semantic embedding vector used by the recommender. */
export const EMBEDDING_DIM = 64;

/** A normalized semantic embedding in R^64 (unit length). */
export type Embedding = number[];

// --- questions ---------------------------------------------------------------

/** A fill-in-the-blank card as stored server-side. */
export type Question = {
  id: string;
  topicId: string;
  context: string;
  question: string; // one self-contained ask, or a sentence with one ___ blank
  answer: string; // canonical display answer
  aliases: string[]; // other accepted forms (matching: lib/answer.ts)
  fact: string; // one-sentence "cool fact" revealed after the answer
  difficulty: number; // stored 0..1; logit-scaled at scoring time (b_i)
  authoredDifficulty?: number; // public familiarity before player calibration
  embedding: Embedding; // e_i in R^64, normalized
  likeCount: number; // aggregate likes, for the rating factor
  dislikeCount: number; // aggregate dislikes, for the rating factor
};

/**
 * What the browser receives for one card. The answer + aliases ship with the
 * card so a typed guess is judged instantly on-device (v0: no anti-cheat).
 */
export type PublicQuestion = {
  id: string;
  topicId: string;
  topicLabel: string;
  context: string;
  question: string;
  answer: string;
  aliases: string[];
  fact: string;
};

export function toPublicQuestion(q: Question, topicLabel: string): PublicQuestion {
  return {
    id: q.id,
    topicId: q.topicId,
    topicLabel,
    context: q.context,
    question: q.question,
    answer: q.answer,
    aliases: q.aliases,
    fact: q.fact,
  };
}

/** How the recommender picked a card. 'guest' = the general (non-personalized) mix. */
export type RecommendationMode = "interest" | "explore" | "cold" | "guest";

/** One served card plus the impression it was logged under. */
export type FeedCard = {
  question: PublicQuestion;
  impressionId: string; // bigint as string
  mode: RecommendationMode;
  interestCount: number;
};

/**
 * How a card ended. null = swiped away without engaging (a skip).
 *  - correct:  typed an accepted answer within the time limit
 *  - revealed: tapped "reveal answer"
 *  - timeout:  the 30s timer ran out
 *  - gave_up:  made at least one wrong guess, then swiped away
 * For the ability model: answered = outcome !== null, correct = outcome === "correct".
 */
export type Outcome = "correct" | "revealed" | "timeout" | "gave_up";

/** What the client reports when it leaves a card (and asks for the next one). */
export type InteractionInput = {
  userId: string;
  sessionId: string;
  questionId: string;
  impressionId: string | null;
  outcome: Outcome | null;
  attempts: number; // typed guesses submitted (0 for a skip)
  liked: boolean;
  responseTimeMs: number; // time on the card
  excludeIds?: string[]; // ids already queued in the client's preload buffer
};

// --- topics ------------------------------------------------------------------

/** A broad onboarding interest. Server-only (carries the centroid). */
export type Topic = {
  id: string; // slug
  label: string;
  sortOrder: number;
  centroid: Embedding | null; // c_topic in R^64; null until seeded
};

/** What the browser may see of a topic. */
export type PublicTopic = { id: string; label: string; sortOrder: number };

// --- users -------------------------------------------------------------------

/**
 * Bayesian ability: a diagonal Gaussian over the 64-D ability vector.
 * `mean` is the point estimate (θ); `variance` is our uncertainty per dimension.
 */
export type Ability = {
  mean: Embedding;
  variance: Embedding;
};

/** One semantic interest cluster for a user. */
export type UserInterest = {
  id: string;
  userId: string;
  centroid: Embedding; // c_m in R^64, normalized
  strength: number; // long-term affinity — accumulates slowly, remembers the past
  momentum: number; // recent-engagement trace in ~[-1,1], time-decayed toward 0
  positiveCount: number; // number of positive interactions seen
  lastUsedAt: string; // ISO timestamp — freshness bonus AND momentum decay reference
};

/**
 * Per-user feed knobs, read by next_question() every swipe. Plain scalars, safe
 * for the client.
 */
export type UserSettings = {
  exploreLevel: number; // [0,1] — 0 = only known interests, 1 = explore constantly
  targetP: number; // target P(correct); higher = easier questions
};

/** Defaults — must match the users-table column defaults in the migration. */
export const DEFAULT_USER_SETTINGS: UserSettings = {
  exploreLevel: 0.1,
  targetP: 0.7,
};

/** Everything the profile screen shows. Display rows only. */
export type ProfileData = {
  name: string | null;
  email: string | null; // null for guests
  isGuest: boolean; // not linked to an account → general (non-personalized) feed
  lifetime: {
    seen: number; // cards served
    answered: number; // cards with an outcome
    correct: number;
    accuracy: number; // 0..1; 0 when nothing answered
    liked: number;
  };
  bestTopics: { topicId: string; label: string; accuracy: number; answered: number }[];
  favoriteTopics: { topicId: string; label: string; plays: number; likes: number }[];
};

/** Uniform server-action result. */
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export type ReportReason = "should_count" | "wrong_answer" | "unclear" | "offensive" | "other";
