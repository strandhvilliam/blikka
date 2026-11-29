import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { dbQuery, firstRowOrFail, withDb, withTransaction } from "../kit/db.ts";
import { PermissionDenied, type Permission, type Role } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { OrganizationNotFound, type Organization } from "./schemas.ts";

const columns = { id: model.organizations.id, name: model.organizations.name };

export class OrganizationsService extends Context.Service<
  OrganizationsService,
  {
    readonly list: (caller: User) => Effect.Effect<ReadonlyArray<Organization & { role: Role }>>;
    readonly create: (caller: User, name: string) => Effect.Effect<Organization>;
    readonly get: (
      caller: User,
      id: string,
    ) => Effect.Effect<
      Organization & { role: Role; permissions: ReadonlyArray<Permission> },
      OrganizationNotFound | PermissionDenied
    >;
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
      const { authorize, selectAccessibleOrganizationIds } = yield* PermissionsService;

      const list = Effect.fn("OrganizationsService.list")(function* (caller: User) {
        return yield* withDb(
          db,
          dbQuery((d) =>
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
              .where(inArray(model.organizations.id, selectAccessibleOrganizationIds(caller, "organization:read")))
              .orderBy(model.organizations.id),
          ),
        );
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

            return organization;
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
        yield* authorize(caller, "organization:write", id);

        return yield* withDb(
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
      });

      const remove = Effect.fn("OrganizationsService.remove")(function* (caller: User, id: string) {
        const { role } = yield* authorize(caller, "organization:write", id);

        if (role !== "owner") {
          return yield* new PermissionDenied();
        }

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
