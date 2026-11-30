import { readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { validateBatch, validateQuestion, type AuthoredQuestion } from "../lib/questions/validate";

// Offline checker for authored question files — no DB, no API, no env needed.
// Question authors run it on their own file and fix every error before handing
// the file back; the importer applies the same rules.
//
// Usage: npx tsx scripts/check-questions.ts content/questions/space.json [more.json ...]
// Exit code 1 when any file has errors.

function expandFileArg(value: string): string[] {
  if (!/[?*]/.test(value)) return [value];
  const folder = dirname(value);
  const pattern = basename(value)
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  const match = new RegExp(`^${pattern}$`, "i");
  return readdirSync(folder).filter((file) => match.test(file)).sort().map((file) => join(folder, file));
}

const files = process.argv.slice(2).flatMap(expandFileArg);
if (files.length === 0) {
  console.error("usage: npx tsx scripts/check-questions.ts <file.json> [...]");
  process.exit(1);
}

let failed = false;

for (const file of files) {
  const expectedTopic = basename(file, ".json");
  let qs: AuthoredQuestion[];
  try {
    qs = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(qs)) throw new Error("top level must be a JSON array");
  } catch (e) {
    console.log(`\n${file}: cannot parse — ${(e as Error).message}`);
    failed = true;
    continue;
  }

  const lines: string[] = [];
  let errors = 0;
  let warnings = 0;
  qs.forEach((q, i) => {
    for (const issue of validateQuestion(q, expectedTopic)) {
      if (issue.level === "error") errors++;
      else warnings++;
      lines.push(`  #${i} ${issue.level.toUpperCase()}: ${issue.message}  [${q?.answer ?? "?"}]`);
    }
  });
  for (const { index, issue } of validateBatch(qs)) {
    if (issue.level === "error") errors++;
    else warnings++;
    lines.push(`  #${index} ${issue.level.toUpperCase()}: ${issue.message}`);
  }

  const easy = qs.filter((q) => q?.difficulty < 0.35).length;
  const hard = qs.filter((q) => q?.difficulty >= 0.65).length;
  const medium = qs.length - easy - hard;
  const subtopics = new Map<string, number>();
  for (const q of qs) subtopics.set(q?.subtopic ?? "(none)", (subtopics.get(q?.subtopic ?? "(none)") ?? 0) + 1);

  console.log(`\n${file}: ${qs.length} questions — ${errors} error(s), ${warnings} warning(s)`);
  console.log(`  difficulty: ${easy} easy (<0.35) · ${medium} medium · ${hard} hard (>=0.65)`);
  console.log(
    `  subtopics: ${[...subtopics.entries()].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(" · ")}`,
  );
  for (const l of lines) console.log(l);
  if (errors > 0) failed = true;
}

process.exit(failed ? 1 : 0);
