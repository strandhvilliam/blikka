import { TransactionRollbackError } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Db } from "../db/Db.ts";
import type { PageParams, Paginated, Pagination } from "./schemas.ts";

const PgError = Schema.Struct({
  code: Schema.String,
  constraint: Schema.optionalKey(Schema.String),
});

const PgErrorWithCause = Schema.Struct({
  cause: PgError,
});

const decodePgError = Schema.decodeUnknownOption(Schema.Union([PgErrorWithCause, PgError]));

export const dbQuery = <A>(run: (db: Db["Service"]) => Promise<A>): Effect.Effect<A, never, Db> =>
  Effect.gen(function* () {
    const db = yield* Db;

    return yield* Effect.promise(() => run(db));
  });

export const firstRow = <A>(run: (db: Db["Service"]) => Promise<Array<A>>): Effect.Effect<A | undefined, never, Db> =>
  Effect.map(dbQuery(run), ([row]) => row);

export const firstRowOrFail = <A, E>(
  run: (db: Db["Service"]) => Promise<Array<A>>,
  onEmpty: () => E,
): Effect.Effect<A, E, Db> =>
  Effect.gen(function* () {
    const row = yield* firstRow(run);

    if (row === undefined) {
      return yield* Effect.fail(onEmpty());
    }

    return row;
  });

export const dbQueryUnique = <A, const H extends Readonly<Record<string, () => Error>>>(
  run: (db: Db["Service"]) => Promise<A>,
  handlers: H,
): Effect.Effect<A, ReturnType<H[keyof H]>, Db> =>
  Effect.gen(function* () {
    const db = yield* Db;

    return yield* Effect.tryPromise({
      try: () => run(db),
      catch: (error): ReturnType<H[keyof H]> => {
        const decoded = decodePgError(error);

        if (Option.isSome(decoded)) {
          const pg = "cause" in decoded.value ? decoded.value.cause : decoded.value;

          if (pg.code === "23505" && pg.constraint !== undefined && Object.hasOwn(handlers, pg.constraint)) {
            const onConflict = handlers[pg.constraint];

            if (onConflict !== undefined) {
              // SAFETY: `Object.hasOwn` confirms `pg.constraint` is a key of `handlers`, so `onConflict()` returns `ReturnType<H[keyof H]>`.
              return onConflict() as ReturnType<H[keyof H]>;
            }
          }
        }

        throw error;
      },
    });
  });

export const withDb = <A, E, R>(
  db: Db["Service"],
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, Exclude<R, Db>> => Effect.provideService(effect, Db, db);

export const withTransaction = <A, E, R>(
  db: Db["Service"],
  body: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, Exclude<R, Db>> =>
  Effect.gen(function* () {
    const context = yield* Effect.context<Exclude<R, Db>>();

    const exit = yield* Effect.promise(async (): Promise<Exit.Exit<A, E>> => {
      let failure: Exit.Exit<A, E> | undefined;

      try {
        return await db.transaction(async (tx) => {
          const exit = await Effect.runPromiseExitWith(context)(Effect.provideService(body, Db, tx));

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
    });

    return yield* exit;
  });

export const transact = <A, E, R>(body: Effect.Effect<A, E, R>): Effect.Effect<A, E, R | Db> =>
  Effect.gen(function* () {
    const db = yield* Db;

    return yield* withTransaction(db, body);
  });

export const DEFAULT_PAGE_LIMIT = 50;

export const paginationOf = (totalCount: number, limit: number): Pagination => ({
  total_count: totalCount,
  max_page: Math.ceil(totalCount / limit),
});

export const pageWindow = (params?: PageParams) => {
  const page = params?.page ?? 1;
  const limit = params?.limit ?? DEFAULT_PAGE_LIMIT;

  return { page, limit, offset: (page - 1) * limit };
};

export const paginate = <A>(
  params: PageParams | undefined,
  queries: {
    readonly count: (db: Db["Service"]) => Promise<Array<{ count: number }>>;
    readonly items: (
      db: Db["Service"],
      window: { readonly limit: number; readonly offset: number },
    ) => Promise<Array<A>>;
  },
): Effect.Effect<Paginated<A>, never, Db> =>
  Effect.gen(function* () {
    const { limit, offset } = pageWindow(params);
    const [totalRow] = yield* dbQuery(queries.count);
    const totalCount = totalRow?.count ?? 0;

    const items =
      totalCount === 0 || offset >= totalCount ? [] : yield* dbQuery((d) => queries.items(d, { limit, offset }));

    return { items, pagination: paginationOf(totalCount, limit) };
  });

export const paginateSlice = <A>(rows: ReadonlyArray<A>, params?: PageParams): Paginated<A> => {
  const { limit, offset } = pageWindow(params);

  return {
    items: rows.slice(offset, offset + limit),
    pagination: paginationOf(rows.length, limit),
  };
};
