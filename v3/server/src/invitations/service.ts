import { and, count, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { dbQuery, firstRow, firstRowOrFail, paginate, withDb, withTransaction } from "../kit/db.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import type { Member } from "../members/schemas.ts";
import type { OrganizationNotFound } from "../organizations/schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { AlreadyMember, InvitationNotFound, type Invitation, type ReceivedInvitation } from "./schemas.ts";

const invitations = model.organizationInvitations;

const columns = {
  id: invitations.id,
  organization_id: invitations.organizationId,
  email: invitations.email,
  expires_at: invitations.expiresAt,
  created_at: invitations.createdAt,
};

const open = and(isNull(invitations.acceptedAt), isNull(invitations.revokedAt));

export class InvitationsService extends Context.Service<
  InvitationsService,
  {
    readonly create: (
      caller: User,
      organizationId: string,
      rawEmail: string,
    ) => Effect.Effect<Invitation, OrganizationNotFound | PermissionDenied | AlreadyMember>;
    readonly received: (caller: User, page?: PageParams) => Effect.Effect<Paginated<ReceivedInvitation>>;
    readonly accept: (caller: User, id: string) => Effect.Effect<Member, InvitationNotFound>;
    readonly list: (
      caller: User,
      query?: { readonly organization_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Invitation>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Invitation, InvitationNotFound>;
    readonly revoke: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | InvitationNotFound>;
  }
>()("blikka/invitations/InvitationsService") {
  static readonly layer = Layer.effect(
    InvitationsService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { authorize, selectAccessibleOrganizationIds } = yield* PermissionsService;

      const manageable = (caller: User) =>
        and(inArray(invitations.organizationId, selectAccessibleOrganizationIds(caller, "members:read")), open);

      const addressedToCaller = (caller: User) => {
        const verifiedEmail = db
          .select({ email: sql<string>`lower(${model.user.email})` })
          .from(model.user)
          .where(and(eq(model.user.id, caller.id), eq(model.user.emailVerified, true)));

        const liveOrganizationIds = db
          .select({ id: model.organizations.id })
          .from(model.organizations)
          .where(isNull(model.organizations.deletedAt));

        return and(
          inArray(invitations.email, verifiedEmail),
          open,
          gt(invitations.expiresAt, sql`now()`),
          inArray(invitations.organizationId, liveOrganizationIds),
        );
      };

      const create = Effect.fn("InvitationsService.create")(function* (
        caller: User,
        organizationId: string,
        rawEmail: string,
      ) {
        yield* authorize(caller, "members:write", organizationId);
        const email = rawEmail.toLowerCase();

        const member = yield* withDb(
          db,
          firstRow((d) =>
            d
              .select({ userId: model.organizationMembers.userId })
              .from(model.organizationMembers)
              .innerJoin(model.user, eq(model.user.id, model.organizationMembers.userId))
              .where(
                and(
                  eq(model.organizationMembers.organizationId, organizationId),
                  isNull(model.organizationMembers.deletedAt),
                  eq(sql`lower(${model.user.email})`, email),
                ),
              ),
          ),
        );

        if (member) {
          return yield* new AlreadyMember();
        }

        const expiresAt = sql`now() + interval '7 days'`;

        const invitation = yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .insert(invitations)
                .values({ organizationId, email, invitedBy: caller.id, expiresAt })
                .onConflictDoUpdate({
                  target: [invitations.organizationId, invitations.email],
                  targetWhere: open,
                  set: { invitedBy: caller.id, expiresAt },
                })
                .returning(columns),
            () => new AlreadyMember(),
          ),
        );

        yield* Effect.logInfo(
          `[invitations] ${caller.email} invited ${email} to organization ${organizationId}. ` +
            `They join by signing in with ${email}.`,
        );

        return invitation;
      });

      const received = Effect.fn("InvitationsService.received")(function* (caller: User, page?: PageParams) {
        const where = addressedToCaller(caller);

        return yield* withDb(
          db,
          paginate(page, {
            count: (d) => d.select({ count: count() }).from(invitations).where(where),
            items: (d, { limit, offset }) =>
              d
                .select({
                  id: invitations.id,
                  organization: { id: model.organizations.id, name: model.organizations.name },
                  invited_by: { name: model.user.name, email: model.user.email },
                  expires_at: invitations.expiresAt,
                  created_at: invitations.createdAt,
                })
                .from(invitations)
                .innerJoin(model.organizations, eq(model.organizations.id, invitations.organizationId))
                .innerJoin(model.user, eq(model.user.id, invitations.invitedBy))
                .where(where)
                .orderBy(invitations.id)
                .limit(limit)
                .offset(offset),
          }),
        );
      });

      const accept = Effect.fn("InvitationsService.accept")(function* (caller: User, id: string) {
        return yield* withTransaction(
          db,
          Effect.gen(function* () {
            const invitation = yield* firstRowOrFail(
              (d) =>
                d
                  .update(invitations)
                  .set({ acceptedAt: sql`now()` })
                  .where(and(eq(invitations.id, id), addressedToCaller(caller)))
                  .returning({ organizationId: invitations.organizationId }),
              () => new InvitationNotFound(),
            );

            yield* dbQuery((d) =>
              d
                .insert(model.organizationMembers)
                .values({ organizationId: invitation.organizationId, userId: caller.id, role: "admin" })
                .onConflictDoNothing({
                  target: [model.organizationMembers.organizationId, model.organizationMembers.userId],
                  where: isNull(model.organizationMembers.deletedAt),
                }),
            );

            return yield* firstRowOrFail(
              (d) =>
                d
                  .select({
                    id: model.organizationMembers.id,
                    user_id: model.organizationMembers.userId,
                    organization_id: model.organizationMembers.organizationId,
                    name: model.user.name,
                    email: model.user.email,
                    role: model.organizationMembers.role,
                    created_at: model.organizationMembers.createdAt,
                  })
                  .from(model.organizationMembers)
                  .innerJoin(model.user, eq(model.user.id, model.organizationMembers.userId))
                  .where(
                    and(
                      eq(model.organizationMembers.organizationId, invitation.organizationId),
                      eq(model.organizationMembers.userId, caller.id),
                      isNull(model.organizationMembers.deletedAt),
                    ),
                  ),
              () => new InvitationNotFound(),
            );
          }),
        );
      });

      const list = Effect.fn("InvitationsService.list")(function* (
        caller: User,
        query?: { readonly organization_id?: string } & PageParams,
      ) {
        const filters = [manageable(caller)];

        if (query?.organization_id) {
          filters.push(eq(invitations.organizationId, query.organization_id));
        }

        const where = and(...filters);

        return yield* withDb(
          db,
          paginate(query, {
            count: (d) => d.select({ count: count() }).from(invitations).where(where),
            items: (d, { limit, offset }) =>
              d.select(columns).from(invitations).where(where).orderBy(invitations.id).limit(limit).offset(offset),
          }),
        );
      });

      const get = Effect.fn("InvitationsService.get")(function* (caller: User, id: string) {
        return yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select(columns)
                .from(invitations)
                .where(and(manageable(caller), eq(invitations.id, id))),
            () => new InvitationNotFound(),
          ),
        );
      });

      const revoke = Effect.fn("InvitationsService.revoke")(function* (caller: User, id: string) {
        const invitation = yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select({ organizationId: invitations.organizationId })
                .from(invitations)
                .where(and(manageable(caller), eq(invitations.id, id))),
            () => new InvitationNotFound(),
          ),
        );

        yield* authorize(caller, "members:write", invitation.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new InvitationNotFound())),
        );

        yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .update(invitations)
                .set({ revokedAt: sql`now()` })
                .where(and(eq(invitations.id, id), open))
                .returning({ id: invitations.id }),
            () => new InvitationNotFound(),
          ),
        );
      });

      return InvitationsService.of({ create, received, accept, list, get, revoke });
    }),
  );
}
