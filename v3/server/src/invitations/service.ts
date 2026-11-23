import { and, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db, transaction } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { PermissionsService } from "../permissions/service.ts";
import { AlreadyMember, InvitationNotFound, type Invitation, type ReceivedInvitation } from "./schemas.ts";
import type { OrganizationNotFound } from "../organizations/schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";

const invitations = model.organizationInvitations;

const columns = {
  id: invitations.id,
  organization_id: invitations.organizationId,
  email: invitations.email,
  expires_at: invitations.expiresAt,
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
    readonly received: (caller: User) => Effect.Effect<ReadonlyArray<ReceivedInvitation>>;
    readonly accept: (caller: User, id: string) => Effect.Effect<{ organization_id: string }, InvitationNotFound>;
    readonly list: (caller: User, organizationId?: string) => Effect.Effect<ReadonlyArray<Invitation>>;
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

        const [member] = yield* Effect.promise(() =>
          db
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
        );

        if (member) {
          return yield* new AlreadyMember();
        }

        const expiresAt = sql`now() + interval '7 days'`;

        const [invitation] = yield* Effect.promise(() =>
          db
            .insert(invitations)
            .values({ organizationId, email, invitedBy: caller.id, expiresAt })
            .onConflictDoUpdate({
              target: [invitations.organizationId, invitations.email],
              targetWhere: open,
              set: { invitedBy: caller.id, expiresAt },
            })
            .returning(columns),
        );

        yield* Effect.logInfo(
          `[invitations] ${caller.email} invited ${email} to organization ${organizationId}. ` +
            `They join by signing in with ${email}.`,
        );

        return invitation!;
      });

      const received = Effect.fn("InvitationsService.received")(function* (caller: User) {
        return yield* Effect.promise(() =>
          db
            .select({
              id: invitations.id,
              organization: { id: model.organizations.id, name: model.organizations.name },
              invited_by: { name: model.user.name, email: model.user.email },
              expires_at: invitations.expiresAt,
            })
            .from(invitations)
            .innerJoin(model.organizations, eq(model.organizations.id, invitations.organizationId))
            .innerJoin(model.user, eq(model.user.id, invitations.invitedBy))
            .where(addressedToCaller(caller))
            .orderBy(invitations.id),
        );
      });

      const accept = Effect.fn("InvitationsService.accept")(function* (caller: User, id: string) {
        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const [invitation] = yield* Effect.promise(() =>
              tx
                .update(invitations)
                .set({ acceptedAt: sql`now()` })
                .where(and(eq(invitations.id, id), addressedToCaller(caller)))
                .returning({ organizationId: invitations.organizationId }),
            );

            if (!invitation) {
              return yield* new InvitationNotFound();
            }

            yield* Effect.promise(() =>
              tx
                .insert(model.organizationMembers)
                .values({ organizationId: invitation.organizationId, userId: caller.id, role: "admin" })
                .onConflictDoUpdate({
                  target: [model.organizationMembers.organizationId, model.organizationMembers.userId],
                  set: { role: "admin", deletedAt: null, createdAt: sql`now()` },
                  setWhere: isNotNull(model.organizationMembers.deletedAt),
                }),
            );

            return { organization_id: invitation.organizationId };
          }),
        );
      });

      const list = Effect.fn("InvitationsService.list")(function* (caller: User, organizationId?: string) {
        const filters = [manageable(caller)];

        if (organizationId) {
          filters.push(eq(invitations.organizationId, organizationId));
        }

        return yield* Effect.promise(() =>
          db
            .select(columns)
            .from(invitations)
            .where(and(...filters))
            .orderBy(invitations.id),
        );
      });

      const revoke = Effect.fn("InvitationsService.revoke")(function* (caller: User, id: string) {
        const [invitation] = yield* Effect.promise(() =>
          db
            .select({ organizationId: invitations.organizationId })
            .from(invitations)
            .where(and(manageable(caller), eq(invitations.id, id))),
        );

        if (!invitation) {
          return yield* new InvitationNotFound();
        }

        yield* authorize(caller, "members:write", invitation.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new InvitationNotFound())),
        );

        const [revoked] = yield* Effect.promise(() =>
          db
            .update(invitations)
            .set({ revokedAt: sql`now()` })
            .where(and(eq(invitations.id, id), open))
            .returning({ id: invitations.id }),
        );

        if (!revoked) {
          return yield* new InvitationNotFound();
        }
      });

      return InvitationsService.of({ create, received, accept, list, revoke });
    }),
  );
}
