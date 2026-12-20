import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { CompetitionNameTaken } from "../competitions/schemas.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { orderBySort } from "../db/sorting.ts";
import { createOrganization, createUser, rolledBack, runner } from "../db/testDb.ts";
import { OrganizationNotFound } from "../organizations/schemas.ts";
import { OrganizationsService } from "../organizations/service.ts";
import { AlreadyRegistered, ReferenceTaken } from "../participants/schemas.ts";
import { defineSorting } from "./sorting.ts";

test("defineSorting parses ascending and descending sort keys without casts", () => {
  const sorting = defineSorting(["reference", "name"] as const);
  expect(sorting.parse("reference")).toEqual({ key: "reference", descending: false });
  expect(sorting.parse("-name")).toEqual({ key: "name", descending: true });

  const ordered = orderBySort(sorting, "-reference", {
    reference: sql`reference`,
    name: sql`name`,
  });

  expect(ordered.key).toBe("reference");
  expect(ordered.descending).toBe(true);
});

test("Db.transaction provides tx through CurrentTx and rolls back on typed failure", () =>
  rolledBack(async (tx) => {
    const name = crypto.randomUUID();

    const error = await Effect.runPromise(
      Effect.flip(
        Db.use((database) =>
          database.transaction(
            Effect.gen(function* () {
              yield* database.query((db) => db.insert(model.organizations).values({ name, slug: name }));

              return yield* new OrganizationNotFound();
            }),
          ),
        ).pipe(Effect.provide(Db.fromClient(tx))),
      ),
    );

    expect(error._tag).toBe("OrganizationNotFound");
    const rows = await tx.select().from(model.organizations).where(eq(model.organizations.name, name));
    expect(rows).toHaveLength(0);
  }));

test("Db.queryUnique maps each named unique constraint violation to its own domain error", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const organizationId = await createOrganization(tx, owner);
    const slug = `dup-${crypto.randomUUID()}`;
    const dbLayer = Db.fromClient(tx);

    const [competition] = await tx
      .insert(model.competitions)
      .values({ organizationId, name: "First", slug, timeZone: "UTC" })
      .returning({ id: model.competitions.id });

    const slugError = await Effect.runPromise(
      Effect.flip(
        Db.use((database) =>
          database.transaction(
            database.queryUnique(
              (db) => db.insert(model.competitions).values({ organizationId, name: "Second", slug, timeZone: "UTC" }),
              { competitions_slug_unique: () => new CompetitionNameTaken() },
            ),
          ),
        ).pipe(Effect.provide(dbLayer)),
      ),
    );

    expect(slugError._tag).toBe("CompetitionNameTaken");

    await tx.insert(model.participants).values({
      competitionId: competition!.id,
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada@example.com",
      reference: 1,
    });

    const participantHandlers = {
      participants_competition_id_email_unique: () => new AlreadyRegistered(),
      participants_competition_id_reference_unique: () => new ReferenceTaken(),
    };

    const emailError = await Effect.runPromise(
      Effect.flip(
        Db.use((database) =>
          database.transaction(
            database.queryUnique(
              (db) =>
                db.insert(model.participants).values({
                  competitionId: competition!.id,
                  firstName: "Other",
                  lastName: "Person",
                  email: "ada@example.com",
                  reference: 2,
                }),
              participantHandlers,
            ),
          ),
        ).pipe(Effect.provide(dbLayer)),
      ),
    );

    expect(emailError._tag).toBe("AlreadyRegistered");

    const refError = await Effect.runPromise(
      Effect.flip(
        Db.use((database) =>
          database.transaction(
            database.queryUnique(
              (db) =>
                db.insert(model.participants).values({
                  competitionId: competition!.id,
                  firstName: "Grace",
                  lastName: "Hopper",
                  email: "grace@example.com",
                  reference: 1,
                }),
              participantHandlers,
            ),
          ),
        ).pipe(Effect.provide(dbLayer)),
      ),
    );

    expect(refError._tag).toBe("ReferenceTaken");
  }));

test("a platform superadmin can read and write organizations they are not a member of", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const superadmin = await createUser(tx, "Super");

    await tx.update(model.user).set({ platformRole: "superadmin" }).where(eq(model.user.id, superadmin.id));

    const organizations = runner(tx, OrganizationsService, OrganizationsService.layer);
    const before = await organizations.run((o) => o.list(superadmin, { limit: 1 }));
    const organizationId = await createOrganization(tx, owner, "Hidden Club");
    const after = await organizations.run((o) => o.list(superadmin, { limit: 1 }));
    expect(after.pagination.total_count).toBe(before.pagination.total_count + 1);

    const detail = await organizations.run((o) => o.get(superadmin, organizationId));
    expect(detail.name).toBe("Hidden Club");
    expect(detail.role).toBe("owner");
  }));
