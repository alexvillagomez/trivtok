import { mentionsAnswer, normalizeAnswer } from "../answer";

// Structural + quality gate for authored TrivTrek cards. Pure: the offline
// checker and importer run exactly the same rules.

export type AuthoredQuestion = {
  sourceKey?: string;
  topic: string;
  subtopic?: string;
  context: string;
  question: string;
  answer: string;
  aliases: string[];
  fact: string;
  difficulty: number;
};

export type Issue = { level: "error" | "warning"; message: string };

const BLANK = /_{3,}/g;

function words(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

function isSentence(s: string): boolean {
  return /[.!?]["'’”)]?$/.test(s.trim());
}

/** Every issue with one card (empty array = clean). */
export function validateQuestion(q: AuthoredQuestion, expectedTopic?: string): Issue[] {
  const issues: Issue[] = [];
  const err = (message: string) => issues.push({ level: "error", message });
  const warn = (message: string) => issues.push({ level: "warning", message });

  if (!q || typeof q !== "object") return [{ level: "error", message: "not an object" }];

  if (typeof q.topic !== "string" || !q.topic) err("topic is missing");
  else if (expectedTopic && q.topic !== expectedTopic) err(`topic "${q.topic}" should be "${expectedTopic}"`);

  if (q.sourceKey !== undefined && (typeof q.sourceKey !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(q.sourceKey))) err("invalid sourceKey");
  if (typeof q.context !== "string" || !q.context.trim()) err("context is missing");
  else {
    if (q.context.length > 160 || words(q.context) > 26) err("context exceeds 26 words or 160 characters");
    if (q.context.includes("___") || q.context.trim().endsWith("?")) err("context must introduce the question");
  }
  if (typeof q.question !== "string" || !q.question.trim()) err("question is missing");
  else {
    const n = words(q.question);
    const blanks = (q.question.match(BLANK) ?? []).length;
    if (n < 4) err(`question too short (${n} words, min 4)`);
    if (n > 30) err(`question too long (${n} words, max 30)`);
    if (q.question.length > 210) err(`question too long (${q.question.length} chars, max 210)`);
    if (blanks > 1) err("question has more than one ___ blank");
    if (blanks === 0 && !q.question.trim().endsWith("?")) {
      err('question must end with "?" or contain one ___ blank');
    }
    if (/\b(which of (these|the following)|true or false|name (one|any))\b/i.test(q.question)) {
      err("question must ask for exactly one answer (no 'which of these', 'name one', true/false)");
    }
    const vagueReference =
      /\b(this|these|those)\b/.test(q.question) ||
      /^(he|she|it|they|his|her|their|this|these|those)\b/i.test(q.question) ||
      /\bthat (event|match|game|year|battle|war|race|record|demo|idea|object|place|person|pump)\b/i.test(
        q.question,
      );
    if (vagueReference) {
      warn("check that the introductory line clearly identifies the referenced subject");
    }
  }

  if (typeof q.answer !== "string" || !normalizeAnswer(q.answer)) err("answer is missing");
  else {
    const n = words(q.answer);
    const hasShortForm = Array.isArray(q.aliases) && q.aliases.some(a => typeof a === "string" && words(a) > 0 && words(a) <= 4);
    if (n > 4 && !hasShortForm) err("long display answer needs a typeable alias of four words or fewer");
    else if (n > 2) warn(`answer is ${n} words; make sure the short forms people type are aliases`);
    if (q.answer.length > 40) err(`answer too long (${q.answer.length} chars, max 40)`);
  }
  if (!Array.isArray(q.aliases)) err("aliases must be an array (use [] when there are none)");
  else {
    for (const a of q.aliases) {
      if (typeof a !== "string" || !normalizeAnswer(a)) err(`alias "${String(a)}" is empty or not a string`);
      else if (a.length > 60) err(`alias "${a}" is too long`);
    }
  }

  if (typeof q.answer === "string" && Array.isArray(q.aliases) && typeof q.question === "string") {
    const aliases = q.aliases.filter((a) => typeof a === "string");
    if (mentionsAnswer(q.question, q.answer, aliases)) {
      err("question gives away the answer (it contains the answer or an alias)");
    }
    if (typeof q.context === "string" && mentionsAnswer(q.context, q.answer, aliases)) {
      err("context gives away the answer (it contains the answer or an alias)");
    }
  }

  if (typeof q.fact !== "string" || !q.fact.trim()) err("fact is missing");
  else {
    const n = words(q.fact);
    if (n < 6) err(`fact too short (${n} words)`);
    if (n > 36) err(`fact too long (${n} words, max 36)`);
    if (!isSentence(q.fact)) err("fact must be one sentence ending in . ! or ?");
  }

  if (typeof q.difficulty !== "number" || !(q.difficulty >= 0 && q.difficulty <= 1)) {
    err("difficulty must be a number in 0..1");
  }

  return issues;
}

/** Issues that only show up across a whole file (duplicate questions/answers). */
export function validateBatch(qs: AuthoredQuestion[]): { index: number; issue: Issue }[] {
  const out: { index: number; issue: Issue }[] = [];
  const questions = new Map<string, number>();
  const answers = new Map<string, number>();
  const keys = new Set<string>();
  qs.forEach((q, i) => {
    if (!q || typeof q.question !== "string" || typeof q.answer !== "string") return;
    if (q.sourceKey && keys.has(q.sourceKey)) out.push({ index: i, issue: { level: "error", message: "duplicate sourceKey" } });
    if (q.sourceKey) keys.add(q.sourceKey);
    const qk = normalizeAnswer(`${q.context ?? ""} ${q.question}`);
    const seenQuestion = questions.get(qk);
    if (seenQuestion !== undefined) {
      out.push({ index: i, issue: { level: "error", message: `duplicate of #${seenQuestion}` } });
    } else questions.set(qk, i);
    const ak = normalizeAnswer(q.answer);
    const seenAnswer = answers.get(ak);
    if (seenAnswer !== undefined) {
      out.push({
        index: i,
        issue: { level: "warning", message: `same answer as #${seenAnswer} ("${q.answer}"); fine only when the questions differ clearly` },
      });
    } else answers.set(ak, i);
  });
  return out;
}
