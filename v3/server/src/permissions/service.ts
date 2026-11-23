import { and, eq, inArray, isNull, type SQLWrapper } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { OrganizationNotFound } from "../organizations/schemas.ts";
import { permissionsOf, PermissionDenied, rolesWith, type Permission, type Role } from "./permissions.ts";

const members = model.organizationMembers;

const activeMembershipOf = (caller: User) =>
  and(eq(members.userId, caller.id), isNull(members.deletedAt), isNull(model.organizations.deletedAt));

export class PermissionsService extends Context.Service<
  PermissionsService,
  {
    readonly authorize: (
      caller: User,
      permission: Permission,
      organizationId: string,
    ) => Effect.Effect<{ role: Role; permissions: ReadonlyArray<Permission> }, OrganizationNotFound | PermissionDenied>;
    readonly selectAccessibleOrganizationIds: (caller: User, permission: Permission) => SQLWrapper;
  }
>()("blikka/permissions/PermissionsService") {
  static readonly layer = Layer.effect(
    PermissionsService,
    Effect.gen(function* () {
      const db = yield* Db;

      const authorize = Effect.fn("PermissionsService.authorize")(function* (
        caller: User,
        permission: Permission,
        organizationId: string,
      ) {
        const [membership] = yield* Effect.promise(() =>
          db
            .select({ role: members.role })
            .from(members)
            .innerJoin(model.organizations, eq(model.organizations.id, members.organizationId))
            .where(and(eq(members.organizationId, organizationId), activeMembershipOf(caller))),
        );

        if (!membership) {
          return yield* new OrganizationNotFound();
        }

        const permissions = permissionsOf(membership.role);

        if (!permissions.includes(permission)) {
          return yield* new PermissionDenied();
        }

        return { role: membership.role, permissions };
      });

      const selectAccessibleOrganizationIds = (caller: User, permission: Permission) =>
        db
          .select({ id: members.organizationId })
          .from(members)
          .innerJoin(model.organizations, eq(model.organizations.id, members.organizationId))
          .where(and(activeMembershipOf(caller), inArray(members.role, rolesWith(permission))));

      return PermissionsService.of({ authorize, selectAccessibleOrganizationIds });
    }),
  );
}
