import "./loadEnv"; // must be first: loads DATABASE_URL before the client is built
import { sql } from "../lib/db/client";

// Drops every legacy AND current TrivTrek object in the `public` schema so
// `npm run migrate` can rebuild from scratch. Destructive: refuses to run
// without --yes. Never touches the vector extension, the schema itself, or
// anything in auth / storage / other schemas.
// Run: npx tsx scripts/reset-db.ts --yes   (or: npm run db:reset -- --yes)

const VIEWS = ["session_abandonment"];
const TABLES = [
  "question_reports",
  "interactions",
  "impressions",
  "user_interests",
  "users",
  "questions",
  "topics",
  "app_config",
  "schema_migrations",
];

async function main() {
  if (!process.argv.includes("--yes")) {
    console.error("This DROPS all TrivTrek tables, views and functions in public.");
    console.error("Re-run with --yes to confirm.");
    await sql.end();
    process.exit(1);
  }

  for (const v of VIEWS) {
    await sql.unsafe(`drop view if exists public."${v}" cascade`);
    console.log(`dropped view     ${v}`);
  }
  for (const t of TABLES) {
    await sql.unsafe(`drop table if exists public."${t}" cascade`);
    console.log(`dropped table    ${t}`);
  }

  // Every overload of next_question and rec_* in public.
  const fns = await sql<{ name: string; args: string }[]>`
    select p.proname as name, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (p.proname = 'next_question' or p.proname like 'rec\_%')
      and p.prokind = 'f'
    order by p.proname, p.oid
  `;
  for (const f of fns) {
    await sql.unsafe(`drop function if exists public."${f.name}"(${f.args}) cascade`);
    console.log(`dropped function ${f.name}(${f.args})`);
  }

  console.log(`\nDone: ${VIEWS.length} view(s), ${TABLES.length} table(s) and ${fns.length} function(s) processed.`);
  await sql.end();
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
