import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { dbQuery, firstRowOrFail, paginate, withDb, withTransaction } from "../kit/db.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { permissionsOf, type PermissionDenied, type Role } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { OrganizationNotFound, type Organization } from "./schemas.ts";

const columns = {
  id: model.organizations.id,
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
      const db = yield* Db;
      const { authorize, authorizeOwner, selectAccessibleOrganizationIds } = yield* PermissionsService;

      const list = Effect.fn("OrganizationsService.list")(function* (caller: User, page?: PageParams) {
        const where = inArray(model.organizations.id, selectAccessibleOrganizationIds(caller, "organization:read"));

        const { items, pagination } = yield* withDb(
          db,
          paginate(page, {
            count: (d) => d.select({ count: count() }).from(model.organizations).where(where),
            items: (d, { limit, offset }) =>
              d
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
          }),
        );

        return { items: items.map((row) => ({ ...row, permissions: permissionsOf(row.role) })), pagination };
      });

      const create = Effect.fn("OrganizationsService.create")(function* (caller: User, name: string) {
        return yield* withTransaction(
          db,
          Effect.gen(function* () {
            const organization = yield* firstRowOrFail(
              (d) => d.insert(model.organizations).values({ name }).returning(columns),
              () => new OrganizationNotFound(),
            ).pipe(Effect.orDie);

            yield* dbQuery((d) =>
              d
                .insert(model.organizationMembers)
                .values({ organizationId: organization.id, userId: caller.id, role: "owner" }),
            );

            return { ...organization, role: "owner" as const, permissions: permissionsOf("owner") };
          }),
        );
      });

      const get = Effect.fn("OrganizationsService.get")(function* (caller: User, id: string) {
        const { role, permissions } = yield* authorize(caller, "organization:read", id);

        const organization = yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select(columns)
                .from(model.organizations)
                .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt))),
            () => new OrganizationNotFound(),
          ),
        );

        return { ...organization, role, permissions };
      });

      const update = Effect.fn("OrganizationsService.update")(function* (caller: User, id: string, name: string) {
        const { role, permissions } = yield* authorize(caller, "organization:write", id);

        const organization = yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .update(model.organizations)
                .set({ name })
                .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt)))
                .returning(columns),
            () => new OrganizationNotFound(),
          ),
        );

        return { ...organization, role, permissions };
      });

      const remove = Effect.fn("OrganizationsService.remove")(function* (caller: User, id: string) {
        yield* authorizeOwner(caller, "organization:write", id);

        yield* withDb(
          db,
          dbQuery((d) =>
            d
              .update(model.organizations)
              .set({ deletedAt: sql`now()` })
              .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt))),
          ),
        );
      });

      return OrganizationsService.of({ list, create, get, update, remove });
    }),
  );
}
