import * as Cloudflare from "@alchemy.run/cloudflare";
import { is, sql, TransactionRollbackError } from "drizzle-orm";
import { drizzle, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core/async";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { Pool } from "pg";
import { pageWindow, paginationOf } from "../kit/pagination.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";

const CONNECTION_TIMEOUT_MS = 5_000;
const QUERY_TIMEOUT_MS = 15_000;
const TRANSACTION_LOCK_TIMEOUT = "5s";
const TRANSACTION_STATEMENT_TIMEOUT = "15s";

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

export type DrizzleClient = PgAsyncDatabase<NodePgQueryResultHKT>;

export type Tx = Parameters<Parameters<DrizzleClient["transaction"]>[0]>[0];

export class DatabaseError extends Schema.TaggedError<DatabaseError>()("DatabaseError", {
  cause: Schema.Defect(),
}) {}

const PgError = Schema.Struct({
  code: Schema.String,
  constraint: Schema.optionalKey(Schema.String),
});

const PgErrorWithCause = Schema.Struct({
  cause: PgError,
});

const decodePgError = Schema.decodeUnknownOption(Schema.Union([PgErrorWithCause, PgError]));

const matchUniqueViolation = <const H extends Readonly<Record<string, () => Error>>>(
  error: DatabaseError,
  handlers: H,
): Option.Option<ReturnType<H[keyof H]>> => {
  const decoded = decodePgError(error.cause);

  if (Option.isNone(decoded)) {
    return Option.none();
  }

  const pg = "cause" in decoded.value ? decoded.value.cause : decoded.value;

  if (pg.code !== "23505" || pg.constraint === undefined || !Object.hasOwn(handlers, pg.constraint)) {
    return Option.none();
  }

  const onConflict = handlers[pg.constraint];

  if (onConflict === undefined) {
    return Option.none();
  }

  // SAFETY: `Object.hasOwn` confirms `pg.constraint` is a key of `handlers`, so `onConflict()` returns `ReturnType<H[keyof H]>`.
  return Option.some(onConflict() as ReturnType<H[keyof H]>);
};

// Pure query-builder AST (no socket) for constructing subqueries and `$count` expressions at layer-init time.
const queryBuilder: DrizzleClient = drizzle.mock();

type DbTarget = {
  readonly pool: Pool | undefined;
  readonly client: DrizzleClient;
};

type ActiveTx = {
  readonly client: DrizzleClient;
  readonly depth: number;
};

const RequestTarget = Context.Reference<Effect.Effect<DbTarget>>("blikka/db/RequestTarget", {
  defaultValue: () =>
    Effect.die(
      new DatabaseError({ cause: new Error("Db request scope is not initialized; wrap with withHyperdrive") }),
    ),
});

const CurrentTx = Context.Reference<Option.Option<ActiveTx>>("blikka/db/CurrentTx", {
  defaultValue: () => Option.none(),
});

const makeDb = (resolveTarget: Effect.Effect<DbTarget>): Db["Service"] => {
  const client: Effect.Effect<DrizzleClient> = Effect.gen(function* () {
    const active = yield* CurrentTx;

    if (Option.isSome(active)) {
      return active.value.client;
    }

    return (yield* resolveTarget).client;
  });

  const pool: Effect.Effect<Pool> = Effect.gen(function* () {
    const target = yield* resolveTarget;

    if (target.pool === undefined) {
      return yield* Effect.die(new DatabaseError({ cause: new Error("Db is not backed by a connection pool") }));
    }

    return target.pool;
  });

  const concurrency: Effect.Effect<"unbounded" | 1> = Effect.gen(function* () {
    const active = yield* CurrentTx;

    if (Option.isSome(active)) {
      return 1;
    }

    const target = yield* resolveTarget;

    return target.pool === undefined ? 1 : "unbounded";
  });

  const runRaw = <A>(run: (db: DrizzleClient) => Promise<A>): Effect.Effect<A, DatabaseError> =>
    Effect.gen(function* () {
      const db = yield* client;

      return yield* Effect.tryPromise({
        try: () => run(db),
        catch: (cause) => new DatabaseError({ cause }),
      });
    });

  const query = <A>(run: (db: DrizzleClient) => Promise<A>): Effect.Effect<A> =>
    runRaw(run).pipe(Effect.orDie, Effect.withSpan("Db.query"));

  const firstRow = <A>(run: (db: DrizzleClient) => Promise<Array<A>>): Effect.Effect<A | undefined> =>
    Effect.map(query(run), ([row]) => row);

  const firstRowOrFail = <A, E>(run: (db: DrizzleClient) => Promise<Array<A>>, onEmpty: () => E): Effect.Effect<A, E> =>
    Effect.gen(function* () {
      const row = yield* firstRow(run);

      if (row === undefined) {
        return yield* Effect.fail(onEmpty());
      }

      return row;
    });

  const returningOne = <A>(run: (db: DrizzleClient) => Promise<Array<A>>): Effect.Effect<A> =>
    Effect.gen(function* () {
      const row = yield* firstRow(run);

      if (row === undefined) {
        return yield* Effect.die(new DatabaseError({ cause: new Error("Expected query to return a row") }));
      }

      return row;
    });

  const queryUnique = <A, const H extends Readonly<Record<string, () => Error>>>(
    run: (db: DrizzleClient) => Promise<A>,
    handlers: H,
  ): Effect.Effect<A, ReturnType<H[keyof H]>> =>
    runRaw(run).pipe(
      Effect.catch((error) =>
        Option.match(matchUniqueViolation(error, handlers), {
          onNone: () => Effect.die(error),
          onSome: (domainError) => Effect.fail(domainError),
        }),
      ),
      Effect.withSpan("Db.queryUnique"),
    );

  const paginate = <A>(
    params: PageParams | undefined,
    queries: {
      readonly count: (db: DrizzleClient) => Promise<Array<{ count: number }>>;
      readonly items: (
        db: DrizzleClient,
        window: { readonly limit: number; readonly offset: number },
      ) => Promise<Array<A>>;
    },
  ): Effect.Effect<Paginated<A>> =>
    Effect.gen(function* () {
      const { limit, offset } = pageWindow(params);

      if (offset === 0) {
        const mode = yield* concurrency;

        const [[totalRow], items] = yield* Effect.all(
          [query(queries.count), query((db) => queries.items(db, { limit, offset }))],
          { concurrency: mode },
        );

        return { items, pagination: paginationOf(totalRow?.count ?? 0, limit) };
      }

      const [totalRow] = yield* query(queries.count);
      const totalCount = totalRow?.count ?? 0;

      const items =
        totalCount === 0 || offset >= totalCount ? [] : yield* query((db) => queries.items(db, { limit, offset }));

      return { items, pagination: paginationOf(totalCount, limit) };
    });

  const runSavepoint = <A, E, R>(
    txClient: DrizzleClient,
    depth: number,
    restore: <A2, E2, R2>(effect: Effect.Effect<A2, E2, R2>) => Effect.Effect<A2, E2, R2>,
    body: Effect.Effect<A, E, R>,
  ): Effect.Effect<A, E, R> =>
    Effect.gen(function* () {
      const savepoint = `sp${depth}`;

      yield* Effect.tryPromise({
        try: () => txClient.execute(sql.raw(`savepoint ${savepoint}`)),
        catch: (cause) => new DatabaseError({ cause }),
      }).pipe(Effect.orDie);

      const exit = yield* Effect.exit(
        Effect.provideService(restore(body), CurrentTx, Option.some({ client: txClient, depth })),
      );

      if (Exit.isSuccess(exit)) {
        yield* Effect.tryPromise({
          try: () => txClient.execute(sql.raw(`release savepoint ${savepoint}`)),
          catch: (cause) => new DatabaseError({ cause }),
        }).pipe(Effect.orDie);
      } else {
        yield* Effect.tryPromise({
          try: () => txClient.execute(sql.raw(`rollback to savepoint ${savepoint}`)),
          catch: (cause) => new DatabaseError({ cause }),
        }).pipe(Effect.catch((error) => Effect.logWarning("savepoint rollback failed", error)));
      }

      return yield* exit;
    });

  const transaction = <A, E, R>(body: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const active = yield* CurrentTx;

        if (Option.isSome(active)) {
          return yield* runSavepoint(active.value.client, active.value.depth + 1, restore, body);
        }

        const target = yield* resolveTarget;
        const activePool = target.pool;

        if (activePool === undefined) {
          const context = yield* Effect.context<R>();

          const exit = yield* Effect.tryPromise({
            try: async (signal): Promise<Exit.Exit<A, E>> => {
              let failure: Exit.Exit<A, E> | undefined;

              try {
                return await target.client.transaction(async (tx) => {
                  const innerExit = await Effect.runPromiseExitWith(context)(
                    Effect.provideService(body, CurrentTx, Option.some({ client: tx, depth: 1 })),
                    { signal },
                  );

                  if (Exit.isFailure(innerExit)) {
                    failure = innerExit;
                    tx.rollback();
                  }

                  return innerExit;
                });
              } catch (error) {
                if (failure && is(error, TransactionRollbackError)) {
                  return failure;
                }

                throw error;
              }
            },
            catch: (cause) => new DatabaseError({ cause }),
          }).pipe(Effect.orDie);

          return yield* exit;
        }

        const checkedOut = yield* Effect.tryPromise({
          try: () => activePool.connect(),
          catch: (cause) => new DatabaseError({ cause }),
        }).pipe(Effect.orDie);

        let connectionError: Error | undefined;
        let txError: Error | undefined;
        let rollbackError: Error | undefined;

        const onConnectionError = (error: Error) => {
          connectionError ??= error;
        };

        checkedOut.on("error", onConnectionError);

        const release = Effect.sync(() => {
          if (!connectionError) {
            checkedOut.off("error", onConnectionError);
          }

          checkedOut.release(connectionError ?? rollbackError ?? txError);
        });

        const txClient: DrizzleClient = drizzle({ client: checkedOut });

        return yield* Effect.gen(function* () {
          // Standalone BEGIN so Hyperdrive pins the pooled connection before SET LOCAL.
          yield* Effect.tryPromise({
            try: async () => {
              await checkedOut.query("begin");
              await checkedOut.query(
                `set local lock_timeout = '${TRANSACTION_LOCK_TIMEOUT}'; set local statement_timeout = '${TRANSACTION_STATEMENT_TIMEOUT}'`,
              );
            },
            catch: (cause) => {
              txError = Predicate.isError(cause) ? cause : new Error(String(cause));

              return new DatabaseError({ cause });
            },
          }).pipe(Effect.orDie);

          const exit = yield* Effect.exit(
            Effect.provideService(restore(body), CurrentTx, Option.some({ client: txClient, depth: 0 })),
          );

          if (Exit.isSuccess(exit)) {
            yield* Effect.tryPromise({
              try: () => checkedOut.query("commit"),
              catch: (cause) => {
                txError = Predicate.isError(cause) ? cause : new Error(String(cause));

                return new DatabaseError({ cause });
              },
            }).pipe(Effect.orDie);
          } else if (!connectionError) {
            yield* Effect.tryPromise({
              try: () => checkedOut.query("rollback"),
              catch: (cause) => {
                rollbackError = Predicate.isError(cause) ? cause : new Error(String(cause));

                return new DatabaseError({ cause });
              },
            }).pipe(Effect.catch((error) => Effect.logWarning("transaction rollback failed", error)));
          }

          return yield* exit;
        }).pipe(Effect.ensuring(release));
      }),
    ).pipe(Effect.withSpan("Db.transaction"));

  return Db.of({
    client,
    pool,
    concurrency,
    builder: queryBuilder,
    query,
    firstRow,
    firstRowOrFail,
    returningOne,
    queryUnique,
    paginate,
    transaction,
  });
};

export class Db extends Context.Service<
  Db,
  {
    readonly client: Effect.Effect<DrizzleClient>;
    readonly pool: Effect.Effect<Pool>;
    readonly concurrency: Effect.Effect<"unbounded" | 1>;
    readonly builder: DrizzleClient;
    readonly query: <A>(run: (db: DrizzleClient) => Promise<A>) => Effect.Effect<A>;
    readonly firstRow: <A>(run: (db: DrizzleClient) => Promise<Array<A>>) => Effect.Effect<A | undefined>;
    readonly firstRowOrFail: <A, E>(
      run: (db: DrizzleClient) => Promise<Array<A>>,
      onEmpty: () => E,
    ) => Effect.Effect<A, E>;
    readonly returningOne: <A>(run: (db: DrizzleClient) => Promise<Array<A>>) => Effect.Effect<A>;
    readonly queryUnique: <A, const H extends Readonly<Record<string, () => Error>>>(
      run: (db: DrizzleClient) => Promise<A>,
      handlers: H,
    ) => Effect.Effect<A, ReturnType<H[keyof H]>>;
    readonly paginate: <A>(
      params: PageParams | undefined,
      queries: {
        readonly count: (db: DrizzleClient) => Promise<Array<{ count: number }>>;
        readonly items: (
          db: DrizzleClient,
          window: { readonly limit: number; readonly offset: number },
        ) => Promise<Array<A>>;
      },
    ) => Effect.Effect<Paginated<A>>;
    readonly transaction: <A, E, R>(body: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
  }
>()("blikka/db/Db") {
  static readonly layer = Layer.sync(Db, () => makeDb(Effect.flatten(RequestTarget)));

  static readonly fromClient = (client: DrizzleClient) =>
    Layer.sync(Db, () => makeDb(Effect.succeed({ pool: undefined, client })));

  static readonly fromPool = (pool: Pool) =>
    Layer.sync(Db, () => makeDb(Effect.succeed({ pool, client: drizzle({ client: pool }) })));
}

export const withHyperdrive =
  (hyperdrive: Cloudflare.Hyperdrive.ConnectClient) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const url = yield* hyperdrive.connectionString;
      const scope = yield* Effect.scope;

      const getTarget = yield* Effect.cached(
        Effect.gen(function* () {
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
        }).pipe(Scope.provide(scope)),
      );

      return yield* Effect.provideService(effect, RequestTarget, getTarget);
    });
