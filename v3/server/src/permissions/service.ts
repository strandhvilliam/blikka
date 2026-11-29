import { and, eq, inArray, isNull, sql, type SQLWrapper } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { firstRow, withDb } from "../kit/db.ts";
import { OrganizationNotFound } from "../organizations/schemas.ts";
import { Permission, PermissionDenied, permissionsOf, requireOwner, rolesWith, type Role } from "./permissions.ts";

const members = model.organizationMembers;

export class PermissionsService extends Context.Service<
  PermissionsService,
  {
    readonly authorize: (
      caller: User,
      permission: Permission,
      organizationId: string,
    ) => Effect.Effect<{ role: Role; permissions: ReadonlyArray<Permission> }, OrganizationNotFound | PermissionDenied>;
    readonly authorizeOwner: (
      caller: User,
      permission: Permission,
      organizationId: string,
    ) => Effect.Effect<{ role: Role; permissions: ReadonlyArray<Permission> }, OrganizationNotFound | PermissionDenied>;
    readonly authorizeCompetition: (
      caller: User,
      permission: Permission,
      competitionId: string,
    ) => Effect.Effect<
      { organizationId: string; role: Role; permissions: ReadonlyArray<Permission> },
      CompetitionNotFound | PermissionDenied
    >;
    readonly selectAccessibleOrganizationIds: (caller: User, permission: Permission) => SQLWrapper;
    readonly selectAccessibleCompetitionIds: (caller: User, permission: Permission) => SQLWrapper;
  }
>()("blikka/permissions/PermissionsService") {
  static readonly layer = Layer.effect(
    PermissionsService,
    Effect.gen(function* () {
      const db = yield* Db;

      const isSuperadmin = (caller: User) =>
        db
          .select({ one: sql`1` })
          .from(model.user)
          .where(and(eq(model.user.id, caller.id), eq(model.user.platformRole, "superadmin")));

      const authorize = Effect.fn("PermissionsService.authorize")(function* (
        caller: User,
        permission: Permission,
        organizationId: string,
      ) {
        const access = yield* withDb(
          db,
          firstRow((d) =>
            d
              .select({ role: members.role, platformRole: model.user.platformRole })
              .from(model.organizations)
              .innerJoin(model.user, eq(model.user.id, caller.id))
              .leftJoin(
                members,
                and(
                  eq(members.organizationId, model.organizations.id),
                  eq(members.userId, caller.id),
                  isNull(members.deletedAt),
                ),
              )
              .where(and(eq(model.organizations.id, organizationId), isNull(model.organizations.deletedAt))),
          ),
        );

        if (!access) {
          return yield* new OrganizationNotFound();
        }

        if (access.platformRole === "superadmin") {
          return { role: "owner" as const, permissions: Permission.literals };
        }

        if (!access.role) {
          return yield* new OrganizationNotFound();
        }

        const permissions = permissionsOf(access.role);

        if (!permissions.includes(permission)) {
          return yield* new PermissionDenied();
        }

        return { role: access.role, permissions };
      });

      const authorizeOwner = Effect.fn("PermissionsService.authorizeOwner")(function* (
        caller: User,
        permission: Permission,
        organizationId: string,
      ) {
        const access = yield* authorize(caller, permission, organizationId);

        yield* requireOwner(access.role);

        return access;
      });

      const authorizeCompetition = Effect.fn("PermissionsService.authorizeCompetition")(function* (
        caller: User,
        permission: Permission,
        competitionId: string,
      ) {
        const competition = yield* withDb(
          db,
          firstRow((d) =>
            d
              .select({ organizationId: model.competitions.organizationId })
              .from(model.competitions)
              .where(and(eq(model.competitions.id, competitionId), isNull(model.competitions.deletedAt))),
          ),
        );

        if (!competition) {
          return yield* new CompetitionNotFound();
        }

        const access = yield* authorize(caller, permission, competition.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new CompetitionNotFound())),
        );

        return { organizationId: competition.organizationId, ...access };
      });

      const selectAccessibleOrganizationIds = (caller: User, permission: Permission) =>
        db
          .select({ id: members.organizationId })
          .from(members)
          .innerJoin(model.organizations, eq(model.organizations.id, members.organizationId))
          .where(
            and(
              eq(members.userId, caller.id),
              isNull(members.deletedAt),
              isNull(model.organizations.deletedAt),
              inArray(members.role, rolesWith(permission)),
            ),
          )
          .union(
            db
              .select({ id: model.organizations.id })
              .from(model.organizations)
              .where(and(isNull(model.organizations.deletedAt), sql`exists (${isSuperadmin(caller)})`)),
          );

      const selectAccessibleCompetitionIds = (caller: User, permission: Permission) =>
        db
          .select({ id: model.competitions.id })
          .from(model.competitions)
          .where(
            and(
              inArray(model.competitions.organizationId, selectAccessibleOrganizationIds(caller, permission)),
              isNull(model.competitions.deletedAt),
            ),
          );

      return PermissionsService.of({
        authorize,
        authorizeOwner,
        authorizeCompetition,
        selectAccessibleOrganizationIds,
        selectAccessibleCompetitionIds,
      });
    }),
  );
}
