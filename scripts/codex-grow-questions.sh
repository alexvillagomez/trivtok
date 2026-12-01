#!/usr/bin/env bash
# Grow the question bank with one small Codex job per topic (3 in parallel) until TARGET cards exist.
set -u
cd /f/projects/trivtok-current
TARGET=${1:-5000}
LOG=docs/codex-grow.log
count() { node -e "const fs=require('fs');let n=0;for(const f of fs.readdirSync('content/questions'))if(f.endsWith('.json'))n+=JSON.parse(fs.readFileSync('content/questions/'+f)).length;console.log(n)"; }
one_topic() {
  t="$1"
  cat <<BRIEF | codex exec -m gpt-5.6-sol -c model_reasoning_effort="medium" -s workspace-write -c sandbox_workspace_write.network_access=true - >> "docs/codex-grow-$t.log" 2>&1
In F:\projects\trivtok-current, add 100 NEW trivia cards to content/questions/$t.json (topic id "$t"). Touch ONLY that file. No commits, no DB, no other files.
Follow docs/question-authoring.md exactly: a short context line, one direct ask, full aliases, and a separate reveal fact. Rate difficulty by familiarity to the general public. Include plenty of recognizable starter answers at difficulty <= 0.25.
Go beyond academic: lighthearted, quirky, humorous, pop-culture angles are welcome. No recent events (nothing after 2023 or that changes yearly). Do not repeat any question or answer already in the file.
Give each new card a permanent unique sourceKey within its topic, such as lunar-first-step. Preserve every existing sourceKey.
Append the new cards to the existing JSON array (keep it valid JSON), then run: npx tsx scripts/check-questions.ts content/questions/$t.json and fix until 0 errors.
BRIEF
  echo "$(date +%T) done $t" >> "$LOG"
}
export -f one_topic
TOPICS=$(node -e "console.log(require('./content/topics.json').topics.map(t=>t.id).join(' '))")
while [ "$(count)" -lt "$TARGET" ]; do
  echo "$(date +%T) round start: $(count) cards" >> "$LOG"
  printf '%s\n' $TOPICS | xargs -P 3 -I{} bash -c 'one_topic {}'
done
echo "$(date +%T) reached $(count) cards; importing" >> "$LOG"
npx tsx scripts/check-questions.ts content/questions/*.json >> "$LOG" 2>&1 || exit 1
npm run -s questions:import -- content/questions --local-embeddings >> "$LOG" 2>&1
echo "$(date +%T) import exit $?" >> "$LOG"
