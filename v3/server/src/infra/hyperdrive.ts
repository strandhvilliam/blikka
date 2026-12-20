import * as Cloudflare from "@alchemy.run/cloudflare";
import { makeExecutionMemo } from "alchemy/Runtime/ExecutionMemo";
import { RuntimeContext } from "alchemy/RuntimeContext";
import { drizzle } from "drizzle-orm/node-postgres";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import { Pool } from "pg";
import { DatabaseError, Db, type DbTarget } from "../db/Db.ts";

const CONNECTION_TIMEOUT_MS = 5_000;
const QUERY_TIMEOUT_MS = 15_000;

export const Database = Effect.gen(function* () {
  const url = new URL(Redacted.value(yield* Config.Redacted("DATABASE_URL")));

  return yield* Cloudflare.Hyperdrive.Connection("Database", {
    origin: {
      scheme: "postgres",
      host: url.hostname,
      port: Number(url.port || 5432),
      database: url.pathname.slice(1),
      user: decodeURIComponent(url.username),
      password: Redacted.make(decodeURIComponent(url.password)),
    },
    caching: { disabled: true },
    dev: {
      scheme: "postgres",
      host: "localhost",
      port: 5433,
      database: "blikka",
      user: "postgres",
      password: Redacted.make("postgres"),
      sslmode: "disable",
    },
  });
});

const acquireHyperdriveTarget = (hyperdrive: Cloudflare.Hyperdrive.ConnectClient) =>
  Effect.gen(function* () {
    const url = yield* hyperdrive.connectionString;
    let ending = false;

    const pool = yield* Effect.acquireRelease(
      Effect.sync(() => {
        const created = new Pool({
          connectionString: Redacted.value(url),
          max: 5,
          connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
          query_timeout: QUERY_TIMEOUT_MS,
        });

        created.on("error", (error) => {
          if (ending && error.message === "This socket has been closed.") {
            return;
          }

          console.error("[db] idle pool client error:", error.message);
        });

        return created;
      }),
      (pool) =>
        Effect.tryPromise({
          try: () => {
            ending = true;

            return pool.end();
          },
          catch: (cause) => new DatabaseError({ cause }),
        }).pipe(Effect.catch((error) => Effect.logWarning("db pool close failed", error))),
    );

    return { pool, client: drizzle({ client: pool }) } satisfies DbTarget;
  }).pipe(
    // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Alchemy WorkerBridge provides RuntimeContext per event; phantom erases the type requirement
    Effect.provide(RuntimeContext.phantom),
  );

export const dbFromHyperdrive = (hyperdrive: Cloudflare.Hyperdrive.ConnectClient): Layer.Layer<Db> =>
  Layer.unwrap(
    Effect.gen(function* () {
      const getTarget = yield* makeExecutionMemo(acquireHyperdriveTarget(hyperdrive));

      return Db.fromTarget(getTarget);
    }),
  );
