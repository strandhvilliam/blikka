import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db, transaction } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { MemberNotFound, OwnerCannotBeRemoved, type Member } from "./schemas.ts";

const members = model.organizationMembers;

const columns = {
  user_id: members.userId,
  organization_id: members.organizationId,
  name: model.user.name,
  email: model.user.email,
  role: members.role,
};

const membership = (organizationId: string, userId: string) =>
  and(eq(members.organizationId, organizationId), eq(members.userId, userId), isNull(members.deletedAt));

export class MembersService extends Context.Service<
  MembersService,
  {
    readonly list: (caller: User, organizationId?: string) => Effect.Effect<ReadonlyArray<Member>>;
    readonly remove: (
      caller: User,
      organizationId: string,
      userId: string,
    ) => Effect.Effect<void, PermissionDenied | OwnerCannotBeRemoved | MemberNotFound>;
    readonly transferOwnership: (
      caller: User,
      organizationId: string,
      userId: string,
    ) => Effect.Effect<Member, PermissionDenied | MemberNotFound>;
  }
>()("blikka/members/MembersService") {
  static readonly layer = Layer.effect(
    MembersService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { authorize, selectAccessibleOrganizationIds } = yield* PermissionsService;

      const readable = (caller: User) =>
        and(
          inArray(members.organizationId, selectAccessibleOrganizationIds(caller, "members:read")),
          isNull(members.deletedAt),
        );

      const list = Effect.fn("MembersService.list")(function* (caller: User, organizationId?: string) {
        const filters = [readable(caller)];

        if (organizationId) {
          filters.push(eq(members.organizationId, organizationId));
        }

        return yield* Effect.promise(() =>
          db
            .select(columns)
            .from(members)
            .innerJoin(model.user, eq(model.user.id, members.userId))
            .where(and(...filters))
            .orderBy(members.createdAt),
        );
      });

      const get = Effect.fn("MembersService.get")(function* (caller: User, organizationId: string, userId: string) {
        const [member] = yield* Effect.promise(() =>
          db
            .select(columns)
            .from(members)
            .innerJoin(model.user, eq(model.user.id, members.userId))
            .where(and(readable(caller), membership(organizationId, userId))),
        );

        if (!member) {
          return yield* new MemberNotFound();
        }

        return member;
      });

      const authorizeWrite = (caller: User, organizationId: string) =>
        authorize(caller, "members:write", organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new MemberNotFound())),
        );

      const remove = Effect.fn("MembersService.remove")(function* (
        caller: User,
        organizationId: string,
        userId: string,
      ) {
        const member = yield* get(caller, organizationId, userId);

        if (member.role === "owner") {
          return yield* new OwnerCannotBeRemoved();
        }

        if (userId !== caller.id) {
          yield* authorizeWrite(caller, organizationId);
        }

        yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const [removed] = yield* Effect.promise(() =>
              tx
                .update(members)
                .set({ deletedAt: sql`now()` })
                .where(and(membership(organizationId, userId), ne(members.role, "owner")))
                .returning({ userId: members.userId }),
            );

            if (!removed) {
              return yield* new MemberNotFound();
            }

            const { organizationInvitations: invitations } = model;

            yield* Effect.promise(() =>
              tx
                .update(invitations)
                .set({ revokedAt: sql`now()` })
                .where(
                  and(
                    eq(invitations.organizationId, organizationId),
                    eq(invitations.invitedBy, userId),
                    isNull(invitations.acceptedAt),
                    isNull(invitations.revokedAt),
                  ),
                ),
            );
          }),
        );
      });

      const transferOwnership = Effect.fn("MembersService.transferOwnership")(function* (
        caller: User,
        organizationId: string,
        userId: string,
      ) {
        yield* get(caller, organizationId, userId);
        const { role } = yield* authorizeWrite(caller, organizationId);

        if (role !== "owner" || userId === caller.id) {
          return yield* new PermissionDenied();
        }

        yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const [demoted] = yield* Effect.promise(() =>
              tx
                .update(members)
                .set({ role: "admin" })
                .where(and(membership(organizationId, caller.id), eq(members.role, "owner")))
                .returning({ userId: members.userId }),
            );

            if (!demoted) {
              return yield* new PermissionDenied();
            }

            const [promoted] = yield* Effect.promise(() =>
              tx
                .update(members)
                .set({ role: "owner" })
                .where(membership(organizationId, userId))
                .returning({ userId: members.userId }),
            );

            if (!promoted) {
              return yield* new MemberNotFound();
            }
          }),
        );

        return yield* get(caller, organizationId, userId);
      });

      return MembersService.of({ list, remove, transferOwnership });
    }),
  );
}
