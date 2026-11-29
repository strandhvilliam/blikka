import { isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as Effect from "effect/Effect";
import { Pool } from "pg";
import * as model from "../src/db/model.ts";
import { withDb } from "../src/kit/db.ts";
import { recordProgress } from "../src/participants/progress.ts";

// Fills the stored progress columns for every event, once, after the migration that adds them.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5433/blikka",
  max: 1,
});

const db = drizzle(pool, { schema: model, casing: "snake_case" });

const competitions = await db
  .select({ id: model.competitions.id })
  .from(model.competitions)
  .where(isNull(model.competitions.deletedAt));

for (const { id } of competitions) {
  await db.transaction((tx) => Effect.runPromise(withDb(tx, recordProgress(id))));
}

console.log(`recorded progress for ${competitions.length} events`);

await pool.end();
