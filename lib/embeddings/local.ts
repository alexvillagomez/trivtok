import { compressTo64 } from "./compress";
import { DEDUP_DIM } from "./embed";
import { normalize } from "../vector";

// OFFLINE stand-in for the OpenAI embedding — no API, no network, deterministic.
// Used only when the importer runs with --local-embeddings (e.g. the OpenAI
// account is out of credits). It is a hashed bag of words plus a strong
// per-topic direction, so cards cluster by topic and, within a topic, by shared
// vocabulary. Good enough to run and test the app; NOT a semantic model.
// Replace with real embeddings later: npx tsx scripts/reembed-questions.ts --yes

const RAW_DIM = 1536; // same width as text-embedding-3-small, then compressTo64
const TOPIC_WEIGHT = 0.75;
const TEXT_WEIGHT = 0.66;

const STOP = new Set(
  (
    "the a an and or of in on at to for from by with as is are was were be been being this that these those it its " +
    "what which who whom whose where when why how name called known one two three his her their our your my " +
    "into over under about after before during than then there here has have had do does did not no can could " +
    "would should will just also only most more many much some such each every other another same very often " +
    "first became become later still while because so if but up out off all any both"
  ).split(" "),
);

function tokens(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP.has(t))
    .map((t) => (t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t));
}

/** 32-bit FNV-1a. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Signed feature hashing of unigrams (+ half-weight bigrams), sublinear tf, unit length. */
function hashedBagOfWords(text: string, dim: number): number[] {
  const v = new Array<number>(dim).fill(0);
  const toks = tokens(text);
  const counts = new Map<string, number>();
  toks.forEach((t, i) => {
    counts.set(t, (counts.get(t) ?? 0) + 1);
    if (i > 0) counts.set(`${toks[i - 1]}_${t}`, (counts.get(`${toks[i - 1]}_${t}`) ?? 0) + 0.5);
  });
  for (const [tok, c] of counts) {
    const h = fnv1a(tok);
    v[h % dim] += (h & 0x80000000 ? 1 : -1) * (1 + Math.log(c));
  }
  return normalize(v);
}

/** A fixed pseudo-random unit direction per topic. */
function topicDirection(topicId: string): number[] {
  let seed = fnv1a(`topic:${topicId}`);
  const rand = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5;
  };
  return normalize(Array.from({ length: RAW_DIM }, rand));
}

/** 64-D recommendation vectors (same downstream path as OpenAI: raw → compressTo64). */
export function localRecVectors(texts: string[], topicId: string): number[][] {
  const t = topicDirection(topicId);
  return texts.map((text) => {
    const u = hashedBagOfWords(text, RAW_DIM);
    return compressTo64(u.map((x, i) => TEXT_WEIGHT * x + TOPIC_WEIGHT * t[i]));
  });
}

/** 256-D near-duplicate vectors: wording only (no topic term). */
export function localDedupVectors(texts: string[]): number[][] {
  return texts.map((text) => hashedBagOfWords(text, DEDUP_DIM));
}
