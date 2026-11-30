import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { OrganizationNotFound } from "../organizations/schemas.ts";
import { Db } from "./Db.ts";
import * as model from "./model.ts";
import { rolledBack, type Tx } from "./testDb.ts";

const insertOrganization = Effect.fn("Db.test.insertOrganization")(function* (name: string) {
  const database = yield* Db;

  yield* database.query((db) => db.insert(model.organizations).values({ name }));
});

const named = (tx: Tx, name: string) => tx.select().from(model.organizations).where(eq(model.organizations.name, name));

test("a transaction body that succeeds commits its writes", () =>
  rolledBack(async (tx) => {
    const name = crypto.randomUUID();

    await Effect.runPromise(
      Db.use((database) => database.transaction(insertOrganization(name))).pipe(Effect.provide(Db.fromClient(tx))),
    );

    expect(await named(tx, name)).toHaveLength(1);
  }));

test("a transaction body that fails rolls its writes back and fails with the same error", () =>
  rolledBack(async (tx) => {
    const name = crypto.randomUUID();

    const error = await Effect.runPromise(
      Effect.flip(
        Db.use((database) =>
          database.transaction(
            Effect.gen(function* () {
              yield* insertOrganization(name);

              return yield* new OrganizationNotFound();
            }),
          ),
        ).pipe(Effect.provide(Db.fromClient(tx))),
      ),
    );

    expect(error._tag).toBe("OrganizationNotFound");
    expect(await named(tx, name)).toHaveLength(0);
  }));

test("nested db calls inside a transaction share the active transaction and roll back together", () =>
  rolledBack(async (tx) => {
    const outer = crypto.randomUUID();
    const inner = crypto.randomUUID();

    const error = await Effect.runPromise(
      Effect.flip(
        Effect.gen(function* () {
          const database = yield* Db;

          return yield* database.transaction(
            Effect.gen(function* () {
              yield* database.query((db) => db.insert(model.organizations).values({ name: outer }));

              yield* database.transaction(
                database.query((db) => db.insert(model.organizations).values({ name: inner })),
              );

              return yield* new OrganizationNotFound();
            }),
          );
        }).pipe(Effect.provide(Db.fromClient(tx))),
      ),
    );

    expect(error._tag).toBe("OrganizationNotFound");
    expect(await named(tx, outer)).toHaveLength(0);
    expect(await named(tx, inner)).toHaveLength(0);
  }));
