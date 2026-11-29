import { and, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { dbQuery, firstRowOrFail, paginate, withDb, withTransaction } from "../kit/db.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import type { OrganizationNotFound } from "../organizations/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { MemberNotFound, OwnerCannotBeRemoved, type Member } from "./schemas.ts";

const members = model.organizationMembers;

const columns = {
  id: members.id,
  user_id: members.userId,
  organization_id: members.organizationId,
  name: model.user.name,
  email: model.user.email,
  role: members.role,
  created_at: members.createdAt,
};

const liveMember = (id: string) => and(eq(members.id, id), isNull(members.deletedAt));

const membership = (organizationId: string, userId: string) =>
  and(eq(members.organizationId, organizationId), eq(members.userId, userId), isNull(members.deletedAt));

export class MembersService extends Context.Service<
  MembersService,
  {
    readonly list: (
      caller: User,
      query?: { readonly organization_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Member>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Member, MemberNotFound>;
    readonly remove: (
      caller: User,
      id: string,
    ) => Effect.Effect<void, PermissionDenied | OwnerCannotBeRemoved | MemberNotFound>;
    readonly transferOwnership: (
      caller: User,
      organizationId: string,
      memberId: string,
    ) => Effect.Effect<Member, OrganizationNotFound | PermissionDenied | MemberNotFound>;
  }
>()("blikka/members/MembersService") {
  static readonly layer = Layer.effect(
    MembersService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { authorize, authorizeOwner, selectAccessibleOrganizationIds } = yield* PermissionsService;

      const readable = (caller: User) =>
        and(
          inArray(members.organizationId, selectAccessibleOrganizationIds(caller, "members:read")),
          isNull(members.deletedAt),
        );

      const list = Effect.fn("MembersService.list")(function* (
        caller: User,
        query?: { readonly organization_id?: string } & PageParams,
      ) {
        const filters = [readable(caller)];

        if (query?.organization_id) {
          filters.push(eq(members.organizationId, query.organization_id));
        }

        const where = and(...filters);

        return yield* withDb(
          db,
          paginate(query, {
            count: (d) => d.select({ count: count() }).from(members).where(where),
            items: (d, { limit, offset }) =>
              d
                .select(columns)
                .from(members)
                .innerJoin(model.user, eq(model.user.id, members.userId))
                .where(where)
                .orderBy(members.createdAt, members.id)
                .limit(limit)
                .offset(offset),
          }),
        );
      });

      const get = Effect.fn("MembersService.get")(function* (caller: User, id: string) {
        return yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select(columns)
                .from(members)
                .innerJoin(model.user, eq(model.user.id, members.userId))
                .where(and(readable(caller), liveMember(id))),
            () => new MemberNotFound(),
          ),
        );
      });

      const authorizeWrite = (caller: User, organizationId: string) =>
        authorize(caller, "members:write", organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new MemberNotFound())),
        );

      const remove = Effect.fn("MembersService.remove")(function* (caller: User, id: string) {
        const member = yield* get(caller, id);

        if (member.role === "owner") {
          return yield* new OwnerCannotBeRemoved();
        }

        if (member.user_id !== caller.id) {
          yield* authorizeWrite(caller, member.organization_id);
        }

        yield* withTransaction(
          db,
          Effect.gen(function* () {
            yield* firstRowOrFail(
              (d) =>
                d
                  .update(members)
                  .set({ deletedAt: sql`now()` })
                  .where(and(liveMember(id), ne(members.role, "owner")))
                  .returning({ id: members.id }),
              () => new MemberNotFound(),
            );

            const { organizationInvitations: invitations } = model;

            yield* dbQuery((d) =>
              d
                .update(invitations)
                .set({ revokedAt: sql`now()` })
                .where(
                  and(
                    eq(invitations.organizationId, member.organization_id),
                    eq(invitations.invitedBy, member.user_id),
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
        memberId: string,
      ) {
        yield* authorizeOwner(caller, "members:write", organizationId);

        const target = yield* get(caller, memberId);

        if (target.organization_id !== organizationId) {
          return yield* new MemberNotFound();
        }

        if (target.user_id === caller.id) {
          return yield* new PermissionDenied();
        }

        yield* withTransaction(
          db,
          Effect.gen(function* () {
            yield* firstRowOrFail(
              (d) =>
                d
                  .update(members)
                  .set({ role: "admin" })
                  .where(and(membership(organizationId, caller.id), eq(members.role, "owner")))
                  .returning({ id: members.id }),
              () => new PermissionDenied(),
            );

            yield* firstRowOrFail(
              (d) => d.update(members).set({ role: "owner" }).where(liveMember(memberId)).returning({ id: members.id }),
              () => new MemberNotFound(),
            );
          }),
        );

        return yield* get(caller, memberId);
      });

      return MembersService.of({ list, get, remove, transferOwnership });
    }),
  );
}
