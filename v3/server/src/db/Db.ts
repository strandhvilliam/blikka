import * as Cloudflare from "@alchemy.run/cloudflare";
import { TransactionRollbackError } from "drizzle-orm";
import { drizzle, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core/async";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { Pool } from "pg";
import { pageWindow, paginationOf } from "../kit/pagination.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";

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

const RequestClient = Context.Reference<Effect.Effect<DrizzleClient>>("blikka/db/RequestClient", {
  defaultValue: () =>
    Effect.die(
      new DatabaseError({ cause: new Error("Db request scope is not initialized; wrap with withHyperdrive") }),
    ),
});

const CurrentTx = Context.Reference<Option.Option<DrizzleClient>>("blikka/db/CurrentTx", {
  defaultValue: () => Option.none(),
});

const makeDb = (resolveBase: Effect.Effect<DrizzleClient>): Db["Service"] => {
  const client: Effect.Effect<DrizzleClient> = Effect.gen(function* () {
    const active = yield* CurrentTx;

    if (Option.isSome(active)) {
      return active.value;
    }

    return yield* resolveBase;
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
      const [totalRow] = yield* query(queries.count);
      const totalCount = totalRow?.count ?? 0;

      const items =
        totalCount === 0 || offset >= totalCount ? [] : yield* query((db) => queries.items(db, { limit, offset }));

      return { items, pagination: paginationOf(totalCount, limit) };
    });

  const transaction = <A, E, R>(body: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.gen(function* () {
      const base = yield* client;
      const context = yield* Effect.context<R>();

      const exit = yield* Effect.tryPromise({
        try: async (): Promise<Exit.Exit<A, E>> => {
          let failure: Exit.Exit<A, E> | undefined;

          try {
            return await base.transaction(async (tx) => {
              const exit = await Effect.runPromiseExitWith(context)(
                Effect.provideService(body, CurrentTx, Option.some(tx)),
              );

              if (Exit.isFailure(exit)) {
                failure = exit;
                tx.rollback();
              }

              return exit;
            });
          } catch (error) {
            if (failure && error instanceof TransactionRollbackError) {
              return failure;
            }

            throw error;
          }
        },
        catch: (cause) => new DatabaseError({ cause }),
      }).pipe(Effect.orDie);

      return yield* exit;
    }).pipe(Effect.withSpan("Db.transaction"));

  return Db.of({
    client,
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
  static readonly layer = Layer.sync(Db, () => makeDb(Effect.flatten(RequestClient)));

  static readonly fromClient = (client: DrizzleClient) => Layer.sync(Db, () => makeDb(Effect.succeed(client)));
}

export const withHyperdrive =
  (hyperdrive: Cloudflare.Hyperdrive.ConnectClient) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.scoped(
      Effect.gen(function* () {
        const url = yield* hyperdrive.connectionString;
        const scope = yield* Effect.scope;

        const getClient = yield* Effect.cached(
          Effect.gen(function* () {
            const pool = yield* Effect.acquireRelease(
              Effect.sync(() => new Pool({ connectionString: Redacted.value(url), max: 5 })),
              (pool) => Effect.promise(() => pool.end()),
            );

            return drizzle({ client: pool });
          }).pipe(Scope.provide(scope)),
        );

        return yield* Effect.provideService(effect, RequestClient, getClient);
      }),
    );
