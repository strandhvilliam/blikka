import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { permissionsOf, type PermissionDenied, type Role } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { OrganizationNotFound, orgSlugOf, type Organization } from "./schemas.ts";

type OrganizationRow = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly created_at: Date;
  readonly updated_at: Date;
};

const columns = {
  id: model.organizations.id,
  slug: model.organizations.slug,
  name: model.organizations.name,
  created_at: model.organizations.createdAt,
  updated_at: model.organizations.updatedAt,
};

export class OrganizationsService extends Context.Service<
  OrganizationsService,
  {
    readonly list: (caller: User, page?: PageParams) => Effect.Effect<Paginated<Organization>>;
    readonly create: (caller: User, name: string) => Effect.Effect<Organization>;
    readonly get: (caller: User, id: string) => Effect.Effect<Organization, OrganizationNotFound | PermissionDenied>;
    readonly getBySlug: (
      caller: User,
      slug: string,
    ) => Effect.Effect<Organization, OrganizationNotFound | PermissionDenied>;
    readonly update: (
      caller: User,
      id: string,
      name: string,
    ) => Effect.Effect<Organization, OrganizationNotFound | PermissionDenied>;
    readonly remove: (caller: User, id: string) => Effect.Effect<void, OrganizationNotFound | PermissionDenied>;
  }
>()("blikka/organizations/OrganizationsService") {
  static readonly layer = Layer.effect(
    OrganizationsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const { authorize, authorizeOwner, selectAccessibleOrganizationIds } = yield* PermissionsService;

      const list = Effect.fn("OrganizationsService.list")(function* (caller: User, page?: PageParams) {
        const where = inArray(model.organizations.id, selectAccessibleOrganizationIds(caller, "organization:read"));

        const { items, pagination } = yield* database.paginate(page, {
          count: (db) => db.select({ count: count() }).from(model.organizations).where(where),
          items: (db, { limit, offset }) =>
            db
              .select({
                ...columns,
                role: sql<Role>`coalesce(${model.organizationMembers.role}, 'owner')`,
              })
              .from(model.organizations)
              .leftJoin(
                model.organizationMembers,
                and(
                  eq(model.organizationMembers.organizationId, model.organizations.id),
                  eq(model.organizationMembers.userId, caller.id),
                  isNull(model.organizationMembers.deletedAt),
                ),
              )
              .where(where)
              .orderBy(model.organizations.id)
              .limit(limit)
              .offset(offset),
        });

        return { items: items.map((row) => ({ ...row, permissions: permissionsOf(row.role) })), pagination };
      });

      const insertUniqueOrganization = (name: string, base: string, attempt = 1): Effect.Effect<OrganizationRow> =>
        Effect.gen(function* () {
          const slug =
            attempt === 1 ? base : attempt <= 10 ? `${base}-${attempt}` : `${base}-${crypto.randomUUID().slice(0, 6)}`;

          const inserted = yield* database.firstRow((db) =>
            db
              .insert(model.organizations)
              .values({ name, slug })
              .onConflictDoNothing({
                target: model.organizations.slug,
                where: isNull(model.organizations.deletedAt),
              })
              .returning(columns),
          );

          if (inserted) {
            return inserted;
          }

          return yield* insertUniqueOrganization(name, base, attempt + 1);
        });

      const create = Effect.fn("OrganizationsService.create")(function* (caller: User, name: string) {
        return yield* database.transaction(
          Effect.gen(function* () {
            const organization = yield* insertUniqueOrganization(name, orgSlugOf(name));

            yield* database.query((db) =>
              db
                .insert(model.organizationMembers)
                .values({ organizationId: organization.id, userId: caller.id, role: "owner" }),
            );

            return { ...organization, role: "owner" as const, permissions: permissionsOf("owner") };
          }),
        );
      });

      const get = Effect.fn("OrganizationsService.get")(function* (caller: User, id: string) {
        const { role, permissions } = yield* authorize(caller, "organization:read", id);

        const organization = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(model.organizations)
              .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt))),
          () => new OrganizationNotFound(),
        );

        return { ...organization, role, permissions };
      });

      const getBySlug = Effect.fn("OrganizationsService.getBySlug")(function* (caller: User, slug: string) {
        const match = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: model.organizations.id })
              .from(model.organizations)
              .where(and(eq(model.organizations.slug, slug), isNull(model.organizations.deletedAt))),
          () => new OrganizationNotFound(),
        );

        return yield* get(caller, match.id);
      });

      const update = Effect.fn("OrganizationsService.update")(function* (caller: User, id: string, name: string) {
        const { role, permissions } = yield* authorize(caller, "organization:write", id);

        const organization = yield* database.firstRowOrFail(
          (db) =>
            db
              .update(model.organizations)
              .set({ name })
              .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt)))
              .returning(columns),
          () => new OrganizationNotFound(),
        );

        return { ...organization, role, permissions };
      });

      const remove = Effect.fn("OrganizationsService.remove")(function* (caller: User, id: string) {
        yield* authorizeOwner(caller, "organization:write", id);

        yield* database.query((db) =>
          db
            .update(model.organizations)
            .set({ deletedAt: sql`now()` })
            .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt))),
        );
      });

      return OrganizationsService.of({ list, create, get, getBySlug, update, remove });
    }),
  );
}
