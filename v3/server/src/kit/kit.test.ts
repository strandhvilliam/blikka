import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner } from "../db/testDb.ts";
import { CompetitionNameTaken } from "../competitions/schemas.ts";
import { OrganizationNotFound } from "../organizations/schemas.ts";
import { OrganizationsService } from "../organizations/service.ts";
import { dbQuery, dbQueryUnique, withDb, withTransaction } from "./db.ts";
import { defineSorting } from "./sorting.ts";

test("defineSorting parses ascending and descending sort keys without casts", () => {
  const sorting = defineSorting(["reference", "name"] as const);
  expect(sorting.parse("reference")).toEqual({ key: "reference", descending: false });
  expect(sorting.parse("-name")).toEqual({ key: "name", descending: true });

  const ordered = sorting.order("-reference", {
    reference: sql`reference`,
    name: sql`name`,
  });

  expect(ordered.key).toBe("reference");
  expect(ordered.descending).toBe(true);
});

test("withTransaction provides tx through Db context and rolls back on typed failure", () =>
  rolledBack(async (tx) => {
    const name = crypto.randomUUID();

    const error = await Effect.runPromise(
      Effect.flip(
        withTransaction(
          tx,
          Effect.gen(function* () {
            yield* dbQuery((db) => db.insert(model.organizations).values({ name }));

            return yield* new OrganizationNotFound();
          }),
        ),
      ),
    );

    expect(error._tag).toBe("OrganizationNotFound");
    const rows = await tx.select().from(model.organizations).where(eq(model.organizations.name, name));
    expect(rows).toHaveLength(0);
  }));

test("dbQueryUnique maps a named unique constraint violation to a domain error", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const organizationId = await createOrganization(tx, owner);
    const slug = `dup-${crypto.randomUUID()}`;

    await tx.insert(model.competitions).values({ organizationId, name: "First", slug, timeZone: "UTC" });

    const error = await Effect.runPromise(
      Effect.flip(
        withDb(
          tx,
          dbQueryUnique(
            (db) => db.insert(model.competitions).values({ organizationId, name: "Second", slug, timeZone: "UTC" }),
            "competitions_slug_unique",
            () => new CompetitionNameTaken(),
          ),
        ),
      ),
    );

    expect(error._tag).toBe("CompetitionNameTaken");
  }));

test("a platform superadmin can read and write organizations they are not a member of", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const organizationId = await createOrganization(tx, owner, "Hidden Club");
    const superadmin = await createUser(tx, "Super");

    await tx.update(model.user).set({ platformRole: "superadmin" }).where(eq(model.user.id, superadmin.id));

    const organizations = runner(tx, OrganizationsService, OrganizationsService.layer);
    const visible = await organizations.run((o) => o.list(superadmin));
    expect(visible.some((org) => org.id === organizationId)).toBe(true);

    const detail = await organizations.run((o) => o.get(superadmin, organizationId));
    expect(detail.name).toBe("Hidden Club");
    expect(detail.role).toBe("owner");
  }));
