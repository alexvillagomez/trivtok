// Typed-answer matching for fill-in-the-blank cards. Pure and synchronous —
// safe to import from client components (it touches no DB, no rec math).
//
// A guess is checked against the canonical answer plus every alias. Matching is
// forgiving about things that aren't knowledge: case, accents, punctuation, a
// leading "the/a/an", spacing ("spider man" = "spiderman"), a plural "s", and a
// small typo on longer words. It is strict about anything numeric ("1969" never
// fuzzes to "1968").

export type AnswerVerdict = "correct" | "close" | "wrong";

const ARTICLE = /^(the|a|an) /;

/** Canonical comparison form: lowercase, no accents/punctuation, no leading article. */
export function normalizeAnswer(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip combining accents (é → e)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "") // apostrophes join words: "o'neal" → "oneal"
    .replace(/[^a-z0-9]+/g, " ") // every other symbol is a separator
    .trim()
    .replace(ARTICLE, "")
    .replace(/\s+/g, " ");
}

/** Normalized and with all spaces removed — "spider man" and "spiderman" meet here. */
function compact(s: string): string {
  return normalizeAnswer(s).replace(/ /g, "");
}

/** Optimal-string-alignment distance (Levenshtein + adjacent transpositions). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) d.push([i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** How many typos a target of this compact length tolerates (0 for short or numeric). */
export function typoAllowance(target: string): number {
  if (/[0-9]/.test(target)) return 0;
  if (target.length >= 9) return 2;
  if (target.length >= 5) return 1;
  return 0;
}

/** Every accepted spelling, deduplicated in compact form. */
export function acceptedForms(answer: string, aliases: string[] = []): string[] {
  const out = new Set<string>();
  for (const t of [answer, ...aliases]) {
    const c = compact(t);
    if (c) out.add(c);
  }
  return [...out];
}

/**
 * Judge one guess. "close" means near enough to encourage another try ("so
 * close!") but not near enough to accept.
 */
export function checkAnswer(guess: string, answer: string, aliases: string[] = []): AnswerVerdict {
  const g = compact(guess);
  if (!g) return "wrong";
  let close = false;
  for (const target of acceptedForms(answer, aliases)) {
    if (g === target) return "correct";
    const numeric = /[0-9]/.test(target);
    if (!numeric && (g === target + "s" || g + "s" === target)) return "correct";
    const allowed = typoAllowance(target);
    const dist = editDistance(g, target);
    if (dist <= allowed) return "correct";
    if (!numeric && target.length >= 4 && dist <= allowed + 2) close = true;
  }
  return close ? "close" : "wrong";
}

/**
 * True when `text` mentions any accepted form of the answer as a whole word or
 * phrase — used by the authoring validator to catch cards that give themselves away.
 */
export function mentionsAnswer(text: string, answer: string, aliases: string[] = []): boolean {
  const hay = ` ${normalizeAnswer(text)} `;
  for (const t of [answer, ...aliases]) {
    const n = normalizeAnswer(t);
    if (n.length >= 3 && hay.includes(` ${n} `)) return true;
  }
  return false;
}
