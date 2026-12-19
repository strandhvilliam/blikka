import { isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Pool } from "pg";
import { Db } from "../src/db/Db.ts";
import * as model from "../src/db/model.ts";
import { ProgressService } from "../src/participants/ProgressService.ts";

// Fills the stored progress columns for every event, once, after the migration that adds them.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5433/blikka",
  max: 1,
});

const db = drizzle({ client: pool });

const competitions = await db
  .select({ id: model.competitions.id })
  .from(model.competitions)
  .where(isNull(model.competitions.deletedAt));

for (const { id } of competitions) {
  await db.transaction((tx) =>
    Effect.runPromise(
      Effect.flatMap(ProgressService, (progress) => progress.recordProgress(id)).pipe(
        Effect.provide(ProgressService.layer.pipe(Layer.provide(Db.fromClient(tx)))),
      ),
    ),
  );
}

console.log(`recorded progress for ${competitions.length} events`);

await pool.end();
