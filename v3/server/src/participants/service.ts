import { and, eq, exists, inArray, isNotNull, isNull, ne, not, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db, transaction } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import { AlreadyRegistered, ParticipantNotFound, ReferenceRequired } from "../live/schemas.ts";
import { PermissionsService } from "../permissions/service.ts";
import { type ParticipantCreate, type ParticipantUpdate, ReferenceTaken, type Participant } from "./schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";

const { participants } = model;

// The highest number in the event plus one. Deleted participants count, so their number is never handed to someone
// new. Taken under a for no key update lock on the competition row.
export const nextReference = (competitionId: string) =>
  sql<number>`(select coalesce(max(${participants.reference}), 0) + 1 from ${participants} where ${participants.competitionId} = ${competitionId})`;

export class ParticipantsService extends Context.Service<
  ParticipantsService,
  {
    readonly list: (caller: User, competitionId?: string) => Effect.Effect<ReadonlyArray<Participant>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Participant, ParticipantNotFound>;
    readonly create: (
      caller: User,
      input: ParticipantCreate,
    ) => Effect.Effect<
      Participant,
      | PermissionDenied
      | CompetitionNotFound
      | ReferenceRequired
      | ClassNotFound
      | DivisionNotFound
      | ReferenceTaken
      | AlreadyRegistered
    >;
    readonly update: (
      caller: User,
      id: string,
      patch: ParticipantUpdate,
    ) => Effect.Effect<Participant, PermissionDenied | ParticipantNotFound | ReferenceTaken>;
    readonly remove: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | ParticipantNotFound>;
    readonly claimGuestParticipants: (userId: string) => Effect.Effect<void>;
  }
>()("blikka/participants/ParticipantsService") {
  static readonly layer = Layer.effect(
    ParticipantsService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { authorize, selectAccessibleOrganizationIds } = yield* PermissionsService;

      const columns = {
        id: participants.id,
        competition_id: participants.competitionId,
        name: participants.name,
        email: participants.email,
        class_id: participants.classId,
        division_id: participants.divisionId,
        reference: participants.reference,
        signed_in: sql<boolean>`${participants.userId} is not null`,
        registered_at: participants.registeredAt,
        created_at: participants.createdAt,
        submissions: db.$count(
          model.submissions,
          and(
            eq(model.submissions.participantId, participants.id),
            exists(
              db
                .select({ one: sql`1` })
                .from(model.topics)
                .where(and(eq(model.topics.id, model.submissions.topicId), isNull(model.topics.deletedAt))),
            ),
          ),
        ),
      };

      const readable = (caller: User) => {
        const organizationIds = selectAccessibleOrganizationIds(caller, "participants:read");

        const competitions = db
          .select({ id: model.competitions.id })
          .from(model.competitions)
          .where(
            and(inArray(model.competitions.organizationId, organizationIds), isNull(model.competitions.deletedAt)),
          );

        return and(inArray(participants.competitionId, competitions), isNull(participants.deletedAt));
      };

      const list = Effect.fn("ParticipantsService.list")(function* (caller: User, competitionId?: string) {
        const filters = [readable(caller)];

        if (competitionId) {
          filters.push(eq(participants.competitionId, competitionId));
        }

        return yield* Effect.promise(() =>
          db
            .select(columns)
            .from(participants)
            .where(and(...filters))
            .orderBy(participants.id),
        );
      });

      const get = Effect.fn("ParticipantsService.get")(function* (caller: User, id: string) {
        const [participant] = yield* Effect.promise(() =>
          db
            .select(columns)
            .from(participants)
            .where(and(readable(caller), eq(participants.id, id))),
        );

        if (!participant) {
          return yield* new ParticipantNotFound();
        }

        return participant;
      });

      const writable = Effect.fn("ParticipantsService.writable")(function* (caller: User, id: string) {
        const [row] = yield* Effect.promise(() =>
          db
            .select({ organizationId: model.competitions.organizationId, competitionId: participants.competitionId })
            .from(participants)
            .innerJoin(model.competitions, eq(model.competitions.id, participants.competitionId))
            .where(and(readable(caller), eq(participants.id, id))),
        );

        if (!row) {
          return yield* new ParticipantNotFound();
        }

        yield* authorize(caller, "participants:write", row.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new ParticipantNotFound())),
        );

        return row;
      });

      // An organizer adds someone before the event, say from a ticket system. They aren't registered until they claim the
      // row (ADR-0011). In an event where people type the number they were given, the organizer gives it too.
      const create = Effect.fn("ParticipantsService.create")(function* (caller: User, input: ParticipantCreate) {
        const [competition] = yield* Effect.promise(() =>
          db
            .select({ organizationId: model.competitions.organizationId })
            .from(model.competitions)
            .where(and(eq(model.competitions.id, input.competition_id), isNull(model.competitions.deletedAt))),
        );

        if (!competition) {
          return yield* new CompetitionNotFound();
        }

        yield* authorize(caller, "participants:write", competition.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new CompetitionNotFound())),
        );

        const competitionId = input.competition_id;
        const classId = input.class_id ?? null;
        const divisionId = input.division_id ?? null;

        const id = yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const [locked] = yield* Effect.promise(() =>
              tx
                .select({ referenceMode: model.competitions.referenceMode })
                .from(model.competitions)
                .where(eq(model.competitions.id, competitionId))
                .for("no key update"),
            );

            if (locked!.referenceMode === "typed" && input.reference === undefined) {
              return yield* new ReferenceRequired();
            }

            if (classId) {
              const [found] = yield* Effect.promise(() =>
                tx
                  .select({ id: model.classes.id })
                  .from(model.classes)
                  .where(
                    and(
                      eq(model.classes.id, classId),
                      eq(model.classes.competitionId, competitionId),
                      isNull(model.classes.deletedAt),
                    ),
                  ),
              );

              if (!found) {
                return yield* new ClassNotFound();
              }
            }

            if (divisionId) {
              const [found] = yield* Effect.promise(() =>
                tx
                  .select({ id: model.divisions.id })
                  .from(model.divisions)
                  .where(
                    and(
                      eq(model.divisions.id, divisionId),
                      eq(model.divisions.competitionId, competitionId),
                      isNull(model.divisions.deletedAt),
                    ),
                  ),
              );

              if (!found) {
                return yield* new DivisionNotFound();
              }
            }

            const { reference } = input;

            if (reference !== undefined) {
              const [taken] = yield* Effect.promise(() =>
                tx
                  .select({ id: participants.id })
                  .from(participants)
                  .where(
                    and(
                      eq(participants.competitionId, competitionId),
                      eq(participants.reference, reference),
                      isNull(participants.deletedAt),
                    ),
                  ),
              );

              if (taken) {
                return yield* new ReferenceTaken();
              }
            }

            const [created] = yield* Effect.promise(() =>
              tx
                .insert(participants)
                .values({
                  competitionId,
                  classId,
                  divisionId,
                  name: input.name,
                  email: input.email.toLowerCase(),
                  reference: reference ?? nextReference(competitionId),
                })
                .onConflictDoNothing()
                .returning({ id: participants.id }),
            );

            if (!created) {
              return yield* new AlreadyRegistered();
            }

            return created.id;
          }),
        );

        return yield* get(caller, id).pipe(Effect.orDie);
      });

      const update = Effect.fn("ParticipantsService.update")(function* (
        caller: User,
        id: string,
        patch: ParticipantUpdate,
      ) {
        const { competitionId } = yield* writable(caller, id);
        const { reference } = patch;

        yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            // The same lock registering takes, so a participant registering at this moment can't be given the same number.
            yield* Effect.promise(() =>
              tx
                .select({ id: model.competitions.id })
                .from(model.competitions)
                .where(eq(model.competitions.id, competitionId))
                .for("no key update"),
            );

            if (reference !== undefined) {
              const [taken] = yield* Effect.promise(() =>
                tx
                  .select({ id: participants.id })
                  .from(participants)
                  .where(
                    and(
                      eq(participants.competitionId, competitionId),
                      eq(participants.reference, reference),
                      isNull(participants.deletedAt),
                      ne(participants.id, id),
                    ),
                  ),
              );

              if (taken) {
                return yield* new ReferenceTaken();
              }
            }

            yield* Effect.promise(() =>
              tx
                .update(participants)
                .set({ reference })
                .where(and(eq(participants.id, id), isNull(participants.deletedAt))),
            );
          }),
        );

        return yield* get(caller, id);
      });

      const remove = Effect.fn("ParticipantsService.remove")(function* (caller: User, id: string) {
        yield* writable(caller, id);

        yield* Effect.promise(() =>
          db
            .update(participants)
            .set({ deletedAt: sql`now()` })
            .where(and(eq(participants.id, id), isNull(participants.deletedAt))),
        );
      });

      const claimGuestParticipants = Effect.fn("ParticipantsService.claimGuestParticipants")(function* (
        userId: string,
      ) {
        const { user } = model;

        const [account] = yield* Effect.promise(() =>
          db
            .select({ email: user.email, name: user.name })
            .from(user)
            .where(and(eq(user.id, userId), eq(user.emailVerified, true))),
        );

        if (!account) {
          return;
        }

        let name: string | undefined;

        if (account.name !== "") {
          name = account.name;
        }

        const mine = alias(participants, "mine");

        const alreadyRegistered = exists(
          db
            .select({ id: mine.id })
            .from(mine)
            .where(
              and(eq(mine.competitionId, participants.competitionId), eq(mine.userId, userId), isNull(mine.deletedAt)),
            ),
        );

        yield* Effect.promise(() =>
          db
            .update(participants)
            .set({
              userId,
              name,
              guestTokenHash: null,
            })
            .where(
              and(
                isNull(participants.userId),
                isNull(participants.deletedAt),
                // A row an organizer added in advance is claimed by registering for that event, not by signing in anywhere.
                isNotNull(participants.registeredAt),
                eq(participants.email, account.email.toLowerCase()),
                not(alreadyRegistered),
              ),
            ),
        );
      });

      return ParticipantsService.of({ list, get, create, update, remove, claimGuestParticipants });
    }),
  );
}
