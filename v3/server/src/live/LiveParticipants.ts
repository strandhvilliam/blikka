import { and, count, desc, eq, isNotNull, isNull, notExists, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { type LiveCaller, GUEST_TOKEN_PREFIX } from "../auth/LiveSession.ts";
import { hashTokenEffect, newToken } from "../auth/tokens.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import type { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { PLATFORM_TERMS_VERSION } from "../kit/terms.ts";
import { MediaService } from "../media/service.ts";
import { splitName } from "../participants/name.ts";
import { nextReference, ownedParticipantsFilter, ParticipantRepo } from "../participants/ParticipantRepo.ts";
import { ReferenceTaken } from "../participants/schemas.ts";
import { ParticipantsService } from "../participants/service.ts";
import {
  AlreadyRegistered,
  ClassRequired,
  DivisionRequired,
  EntryLocked,
  GuestDetailsRequired,
  InvalidGuestLink,
  type LiveEvent,
  type LiveGuestRedeem,
  type LiveParticipant,
  ParticipantNotFound,
  ReferenceRequired,
  RegistrationClosed,
  RegistrationMismatch,
} from "./schemas.ts";

const { participants } = model;

class SignedInParticipantRace extends Schema.TaggedError<SignedInParticipantRace>()("SignedInParticipantRace", {}) {}

const liveColumns = {
  id: participants.id,
  competition_id: participants.competitionId,
  first_name: participants.firstName,
  last_name: participants.lastName,
  email: participants.email,
  class_id: participants.classId,
  division_id: participants.divisionId,
  reference: participants.reference,
  created_at: participants.createdAt,
  updated_at: participants.updatedAt,
  signed_in: sql<boolean>`${participants.userId} is not null`,
  added_in_advance: sql<boolean>`${participants.source} = 'organizer'`,
};

export type RegistrationDetails = {
  first_name?: string | undefined;
  last_name?: string | undefined;
  email?: string | undefined;
  class_id?: string | undefined;
  division_id?: string | undefined;
  reference?: number | undefined;
};

export type EntryChanges = {
  first_name?: string | undefined;
  last_name?: string | undefined;
  email?: string | undefined;
  class_id?: string | undefined;
  division_id?: string | undefined;
};

const pick = <R, N>(live: Array<string>, id: string | undefined, required: R, notFound: N) =>
  Effect.gen(function* () {
    if (live.length === 0) {
      return null;
    }

    if (!id) {
      return yield* Effect.fail(required);
    }

    if (!live.includes(id)) {
      return yield* Effect.fail(notFound);
    }

    return id;
  });

const ownedScope = Effect.fn("LiveParticipants.ownedScope")(function* (caller: LiveCaller["Service"]) {
  const filter = yield* ownedParticipantsFilter(caller);

  return filter ?? sql`false`;
});

export class LiveParticipants extends Context.Service<
  LiveParticipants,
  {
    readonly registerGuestParticipant: (
      competitionId: string,
      details: RegistrationDetails,
    ) => Effect.Effect<
      { participant: LiveParticipant; guest_token: string },
      | CompetitionNotFound
      | GuestDetailsRequired
      | RegistrationClosed
      | AlreadyRegistered
      | ClassRequired
      | ClassNotFound
      | DivisionRequired
      | DivisionNotFound
      | ReferenceRequired
      | ReferenceTaken
      | RegistrationMismatch
    >;
    readonly registerSignedInParticipant: (
      user: User,
      competitionId: string,
      details: RegistrationDetails,
    ) => Effect.Effect<
      { participant: LiveParticipant; guest_token: null },
      | CompetitionNotFound
      | RegistrationClosed
      | AlreadyRegistered
      | ClassRequired
      | ClassNotFound
      | DivisionRequired
      | DivisionNotFound
      | ReferenceRequired
      | ReferenceTaken
      | RegistrationMismatch
    >;
    readonly listOwnParticipants: (
      caller: LiveCaller["Service"],
      query?: { readonly competition_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<LiveParticipant>>;
    readonly listOwnEvents: (caller: LiveCaller["Service"], page?: PageParams) => Effect.Effect<Paginated<LiveEvent>>;
    readonly getOwnParticipant: (
      caller: LiveCaller["Service"],
      id: string,
    ) => Effect.Effect<LiveParticipant, ParticipantNotFound>;
    readonly updateOwnParticipant: (
      caller: LiveCaller["Service"],
      id: string,
      changes: EntryChanges,
    ) => Effect.Effect<
      LiveParticipant,
      | ParticipantNotFound
      | CompetitionNotFound
      | RegistrationClosed
      | EntryLocked
      | AlreadyRegistered
      | ClassNotFound
      | DivisionNotFound
    >;
    readonly removeOwnParticipant: (
      caller: LiveCaller["Service"],
      id: string,
    ) => Effect.Effect<
      { competition_id: string },
      ParticipantNotFound | CompetitionNotFound | RegistrationClosed | EntryLocked
    >;
    readonly redeemGuestLink: (token: string) => Effect.Effect<LiveGuestRedeem, InvalidGuestLink>;
  }
>()("blikka/live/LiveParticipants") {
  static readonly layer = Layer.effect(
    LiveParticipants,
    Effect.gen(function* () {
      const database = yield* Db;
      const media = yield* MediaService;

      const { hasLiveClass, hasLiveDivision, lockPublishedCompetitionForKeyShare, lockReferenceAllocation } =
        yield* CompetitionRepo;

      const { findAddedByEmail, hasParticipantSubmissions } = yield* ParticipantRepo;
      const { claimGuestParticipants } = yield* ParticipantsService;

      const lockOpenCompetitionShared = (competitionId: string) =>
        lockPublishedCompetitionForKeyShare(competitionId, () => new RegistrationClosed());

      const activeTermsVersionFor = Effect.fn("LiveParticipants.activeTermsVersionFor")(function* (
        organizationId: string,
      ) {
        const row = yield* database.firstRow((db) =>
          db
            .select({ activeTermsVersionId: model.organizations.activeTermsVersionId })
            .from(model.organizations)
            .where(eq(model.organizations.id, organizationId)),
        );

        return row?.activeTermsVersionId ?? null;
      });

      // The number a new participant gets: the next one, or in a typed event the one the participant was given, if no live
      // participant has it. In an assigned event someone entering again with the email of a removed entry gets its number
      // back, if nobody has taken it since. Runs under lockOpenCompetition.
      const referenceFor = Effect.fn("LiveParticipants.referenceFor")(function* (
        competitionId: string,
        mode: "assigned" | "typed",
        reference: number | undefined,
        email: string,
      ) {
        if (mode === "assigned") {
          const live = alias(participants, "live");

          const previous = database.builder
            .select({ reference: participants.reference })
            .from(participants)
            .where(
              and(
                eq(participants.competitionId, competitionId),
                eq(participants.email, email.toLowerCase()),
                isNotNull(participants.deletedAt),
                notExists(
                  database.builder
                    .select({ id: live.id })
                    .from(live)
                    .where(
                      and(
                        eq(live.competitionId, competitionId),
                        eq(live.reference, participants.reference),
                        isNull(live.deletedAt),
                      ),
                    ),
                ),
              ),
            )
            .orderBy(desc(participants.deletedAt))
            .limit(1);

          return sql<number>`coalesce((${previous}), ${nextReference(competitionId)})`;
        }

        if (reference === undefined) {
          return yield* new ReferenceRequired();
        }

        const taken = yield* database.firstRow((db) =>
          db
            .select({ registeredAt: participants.registeredAt })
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
          // A number an organizer gave someone in advance is only theirs to claim, with their email.
          return yield* taken.registeredAt ? new ReferenceTaken() : new RegistrationMismatch();
        }

        return reference;
      });

      const pickGroups = Effect.fn("LiveParticipants.pickGroups")(function* (
        competitionId: string,
        details: RegistrationDetails,
      ) {
        const { classes, divisions } = model;

        // Classes and divisions in one query, as this runs under the registration lock.
        const live = yield* database.query((db) =>
          db
            .select({ id: classes.id, kind: sql<"class" | "division">`'class'`.as("kind") })
            .from(classes)
            .where(and(eq(classes.competitionId, competitionId), isNull(classes.deletedAt)))
            .unionAll(
              db
                .select({ id: divisions.id, kind: sql<"class" | "division">`'division'`.as("kind") })
                .from(divisions)
                .where(and(eq(divisions.competitionId, competitionId), isNull(divisions.deletedAt))),
            ),
        );

        const idsOf = (kind: "class" | "division") => live.filter((row) => row.kind === kind).map((row) => row.id);

        const classId = yield* pick(idsOf("class"), details.class_id, new ClassRequired(), new ClassNotFound());

        const divisionId = yield* pick(
          idsOf("division"),
          details.division_id,
          new DivisionRequired(),
          new DivisionNotFound(),
        );

        return { classId, divisionId };
      });

      // Registering with a row added in advance: the organizer's name, number, class and division stay, and the participant
      // only picks a class or division the organizer left open.
      const claimAdded = Effect.fn("LiveParticipants.claimAdded")(function* (
        competitionId: string,
        added: { id: string; classId: string | null; divisionId: string | null },
        details: RegistrationDetails,
        owner: { userId: string } | { guestTokenHash: string },
        organizerTermsVersionId: string | null,
      ) {
        const groups = yield* pickGroups(competitionId, {
          ...details,
          class_id: added.classId ?? details.class_id,
          division_id: added.divisionId ?? details.division_id,
        });

        const claimed = yield* database.returningOne((db) =>
          db
            .update(participants)
            .set({
              ...groups,
              ...owner,
              registeredAt: sql`now()`,
              termsAcceptedAt: sql`now()`,
              organizerTermsVersionId,
              platformTermsVersion: PLATFORM_TERMS_VERSION,
            })
            .where(eq(participants.id, added.id))
            .returning(liveColumns),
        );

        return claimed;
      });

      const registerGuestParticipant = Effect.fn("LiveParticipants.registerGuest")(function* (
        competitionId: string,
        details: RegistrationDetails,
      ) {
        const { first_name: firstName, last_name: lastName, email } = details;

        if (!email) {
          return yield* new GuestDetailsRequired();
        }

        const token = newToken(GUEST_TOKEN_PREFIX);
        const guestTokenHash = yield* hashTokenEffect(token);

        return yield* database.transaction(
          Effect.gen(function* () {
            const { organizationId, referenceMode } = yield* lockOpenCompetitionShared(competitionId);
            const organizerTermsVersionId = yield* activeTermsVersionFor(organizationId);
            const added = yield* findAddedByEmail(competitionId, email);

            // A guest proves an added row is theirs with its number and email together; an email alone can be guessed.
            if (added) {
              if (details.reference === undefined) {
                return yield* new ReferenceRequired();
              }

              if (details.reference !== added.reference) {
                return yield* new RegistrationMismatch();
              }

              const participant = yield* claimAdded(
                competitionId,
                added,
                details,
                { guestTokenHash },
                organizerTermsVersionId,
              );

              return { participant, guest_token: token };
            }

            // The number first: someone claiming an added row with the wrong email sends no name, and should hear that
            // the email and number don't match.
            const reference = yield* referenceFor(competitionId, referenceMode, details.reference, email);

            if (!firstName || !lastName) {
              return yield* new GuestDetailsRequired();
            }

            const groups = yield* pickGroups(competitionId, details);

            if (referenceMode === "assigned") {
              yield* lockReferenceAllocation(competitionId);
            }

            const [created] = yield* database.queryUnique(
              (db) =>
                db
                  .insert(participants)
                  .values({
                    competitionId,
                    ...groups,
                    firstName,
                    lastName,
                    email: email.toLowerCase(),
                    guestTokenHash,
                    reference,
                    registeredAt: sql`now()`,
                    termsAcceptedAt: sql`now()`,
                    organizerTermsVersionId,
                    platformTermsVersion: PLATFORM_TERMS_VERSION,
                  })
                  .returning(liveColumns),
              {
                participants_competition_id_email_unique: () => new AlreadyRegistered(),
                participants_competition_id_reference_unique: () => new ReferenceTaken(),
              },
            );

            return { participant: created!, guest_token: token };
          }),
        );
      });

      const registerSignedInParticipant = Effect.fn("LiveParticipants.registerSignedIn")(function* (
        user: User,
        competitionId: string,
        details: RegistrationDetails,
      ) {
        yield* claimGuestParticipants(user.id);

        // Read before the transaction: its lock holds up every other registration to the event.
        const verified = yield* database.firstRow((db) =>
          db
            .select({ id: model.user.id })
            .from(model.user)
            .where(and(eq(model.user.id, user.id), eq(model.user.emailVerified, true))),
        );

        const findOwn = database.firstRow((db) =>
          db
            .select(liveColumns)
            .from(participants)
            .where(
              and(
                eq(participants.competitionId, competitionId),
                eq(participants.userId, user.id),
                isNull(participants.deletedAt),
              ),
            ),
        );

        return yield* database
          .transaction(
            Effect.gen(function* () {
              const { organizationId, referenceMode } = yield* lockOpenCompetitionShared(competitionId);
              const organizerTermsVersionId = yield* activeTermsVersionFor(organizationId);

              const mine: Array<SQL> = [eq(participants.userId, user.id)];

              // A verified email is proof enough to take the row an organizer added for it, whatever number was typed.
              if (verified) {
                mine.push(and(eq(participants.email, user.email.toLowerCase()), isNull(participants.registeredAt))!);
              }

              // Their own participant and the row added for them, in one query.
              const rows = yield* database.query((db) =>
                db
                  .select({ ...liveColumns, registered_at: participants.registeredAt })
                  .from(participants)
                  .where(
                    and(eq(participants.competitionId, competitionId), isNull(participants.deletedAt), or(...mine)),
                  ),
              );

              const existing = rows.find((row) => row.registered_at !== null);

              if (existing) {
                const { registered_at: _, ...participant } = existing;

                return { participant, guest_token: null };
              }

              const added = rows.find((row) => row.registered_at === null);

              if (added) {
                const participant = yield* claimAdded(
                  competitionId,
                  { id: added.id, classId: added.class_id, divisionId: added.division_id },
                  details,
                  { userId: user.id },
                  organizerTermsVersionId,
                );

                return { participant, guest_token: null };
              }

              const groups = yield* pickGroups(competitionId, details);
              const reference = yield* referenceFor(competitionId, referenceMode, details.reference, user.email);

              if (referenceMode === "assigned") {
                yield* lockReferenceAllocation(competitionId);
              }

              const [created] = yield* database.queryUnique(
                (db) =>
                  db
                    .insert(participants)
                    .values({
                      competitionId,
                      ...groups,
                      userId: user.id,
                      // An account without a name, as an email-code one starts, gives the name typed in the entry flow.
                      ...(user.name
                        ? splitName(user.name)
                        : details.first_name && details.last_name
                          ? { firstName: details.first_name, lastName: details.last_name }
                          : { firstName: user.email, lastName: "" }),
                      email: user.email.toLowerCase(),
                      reference,
                      registeredAt: sql`now()`,
                      termsAcceptedAt: sql`now()`,
                      organizerTermsVersionId,
                      platformTermsVersion: PLATFORM_TERMS_VERSION,
                    })
                    .returning(liveColumns),
                {
                  participants_competition_id_user_id_unique: () => new SignedInParticipantRace(),
                  participants_competition_id_email_unique: () => new AlreadyRegistered(),
                  participants_competition_id_reference_unique: () => new ReferenceTaken(),
                },
              );

              return { participant: created!, guest_token: null };
            }),
          )
          .pipe(
            Effect.catchTag("SignedInParticipantRace", () =>
              Effect.gen(function* () {
                const raced = yield* findOwn;

                if (!raced) {
                  return yield* new AlreadyRegistered();
                }

                return { participant: raced, guest_token: null };
              }),
            ),
          );
      });

      const listOwnParticipants = Effect.fn("LiveParticipants.listOwn")(function* (
        caller: LiveCaller["Service"],
        query?: { readonly competition_id?: string } & PageParams,
      ) {
        const filters = [yield* ownedScope(caller)];

        if (query?.competition_id) {
          filters.push(eq(participants.competitionId, query.competition_id));
        }

        const where = and(...filters);

        return yield* database.paginate(query, {
          count: (db) => db.select({ count: count() }).from(participants).where(where),
          items: (db, { limit, offset }) =>
            db.select(liveColumns).from(participants).where(where).orderBy(participants.id).limit(limit).offset(offset),
        });
      });

      // Every published event this caller has registered for, newest first. A draft and a removed event stay off the
      // list: the event page only opens a published one.
      const listOwnEvents = Effect.fn("LiveParticipants.listEvents")(function* (
        caller: LiveCaller["Service"],
        page?: PageParams,
      ) {
        const scope = yield* ownedScope(caller);

        const where = and(
          scope,
          isNotNull(participants.registeredAt),
          isNull(model.competitions.deletedAt),
          isNotNull(model.competitions.publishedAt),
          isNull(model.organizations.deletedAt),
        );

        const result = yield* database.paginate(page, {
          count: (db) =>
            db
              .select({ count: count() })
              .from(participants)
              .innerJoin(model.competitions, eq(model.competitions.id, participants.competitionId))
              .innerJoin(model.organizations, eq(model.organizations.id, model.competitions.organizationId))
              .where(where),
          items: (db, { limit, offset }) =>
            db
              .select({
                participant_id: participants.id,
                competition_id: model.competitions.id,
                slug: model.competitions.slug,
                name: model.competitions.name,
                organization_name: model.organizations.name,
                organization_avatar_key: model.organizations.avatarKey,
                time_zone: model.competitions.timeZone,
                opens_at: model.competitions.opensAt,
                closes_at: model.competitions.closesAt,
                submission_count: participants.submissionCount,
              })
              .from(participants)
              .innerJoin(model.competitions, eq(model.competitions.id, participants.competitionId))
              .innerJoin(model.organizations, eq(model.organizations.id, model.competitions.organizationId))
              .where(where)
              .orderBy(desc(participants.createdAt), desc(participants.id))
              .limit(limit)
              .offset(offset),
        });

        const items = yield* Effect.forEach(
          result.items,
          Effect.fn("LiveParticipants.hydrateOwnEvent")(function* (row) {
            const avatar_url = row.organization_avatar_key
              ? yield* media.publicUrl("avatar", row.organization_avatar_key)
              : null;

            return {
              participant_id: row.participant_id,
              competition_id: row.competition_id,
              slug: row.slug,
              name: row.name,
              organization: {
                name: row.organization_name,
                avatar_url,
              },
              time_zone: row.time_zone,
              opens_at: row.opens_at,
              closes_at: row.closes_at,
              submission_count: row.submission_count,
            } satisfies LiveEvent;
          }),
          { concurrency: 8 },
        );

        return { items, pagination: result.pagination };
      });

      const getOwnParticipant = Effect.fn("LiveParticipants.requireParticipantOwner")(function* (
        caller: LiveCaller["Service"],
        id: string,
      ) {
        const scope = yield* ownedScope(caller);

        return yield* database.firstRowOrFail(
          (db) =>
            db
              .select(liveColumns)
              .from(participants)
              .where(and(scope, eq(participants.id, id))),
          () => new ParticipantNotFound(),
        );
      });

      // A participant fixing their own registration until the event closes. The number is the crew's to change, the
      // email an account's or an organizer's, and the class picks the topics, so it's fixed once a photo is in.
      const updateOwnParticipant = Effect.fn("LiveParticipants.update")(function* (
        caller: LiveCaller["Service"],
        id: string,
        changes: EntryChanges,
      ) {
        const { competition_id: competitionId } = yield* getOwnParticipant(caller, id);

        return yield* database.transaction(
          Effect.gen(function* () {
            yield* lockOpenCompetitionShared(competitionId);

            // For update: submit locks this row for no key update before checking the class, so no upload lands
            // between the check and the change.
            const row = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select(liveColumns)
                  .from(participants)
                  .where(and(eq(participants.id, id), isNull(participants.deletedAt)))
                  .for("update"),
              () => new ParticipantNotFound(),
            );

            const email = changes.email?.toLowerCase();
            const newEmail = email !== undefined && email !== row.email ? email : undefined;
            const newClass = changes.class_id !== row.class_id ? changes.class_id : undefined;
            const newDivision = changes.division_id !== row.division_id ? changes.division_id : undefined;

            // shortcut: a row added in advance keeps its class and division even when the participant picked them
            // while registering, as nothing records who set them; add a column for that if people need to change them.
            if (newEmail !== undefined) {
              if (row.signed_in || row.added_in_advance) {
                return yield* new EntryLocked({ reason: row.signed_in ? "signed_in" : "added_in_advance" });
              }

              const taken = yield* database.firstRow((db) =>
                db
                  .select({ id: participants.id })
                  .from(participants)
                  .where(
                    and(
                      eq(participants.competitionId, competitionId),
                      eq(participants.email, newEmail),
                      isNull(participants.deletedAt),
                    ),
                  ),
              );

              if (taken) {
                return yield* new AlreadyRegistered();
              }
            }

            if (newClass !== undefined) {
              if (row.added_in_advance || (yield* hasParticipantSubmissions(id))) {
                return yield* new EntryLocked({
                  reason: row.added_in_advance ? "added_in_advance" : "has_submissions",
                });
              }

              if (!(yield* hasLiveClass(competitionId, newClass))) {
                return yield* new ClassNotFound();
              }
            }

            if (newDivision !== undefined) {
              if (row.added_in_advance) {
                return yield* new EntryLocked({ reason: "added_in_advance" });
              }

              if (!(yield* hasLiveDivision(competitionId, newDivision))) {
                return yield* new DivisionNotFound();
              }
            }

            if (
              changes.first_name === undefined &&
              changes.last_name === undefined &&
              !newEmail &&
              !newClass &&
              !newDivision
            ) {
              return row;
            }

            // Without a photo in, the saved progress still has its defaults, so a new class leaves nothing to redo.
            const [updated] = yield* database.queryUnique(
              (db) =>
                db
                  .update(participants)
                  .set({
                    firstName: changes.first_name,
                    lastName: changes.last_name,
                    email: newEmail,
                    classId: newClass,
                    divisionId: newDivision,
                  })
                  .where(eq(participants.id, id))
                  .returning(liveColumns),
              {
                participants_competition_id_email_unique: () => new AlreadyRegistered(),
              },
            );

            if (!updated) {
              return yield* new ParticipantNotFound();
            }

            return updated;
          }),
        );
      });

      // A participant starting over removes their own entry, so they can enter again from the beginning. Only before
      // their first upload, as the photos belong to the entry, and never a row an organizer added, which is theirs.
      const removeOwnParticipant = Effect.fn("LiveParticipants.remove")(function* (
        caller: LiveCaller["Service"],
        id: string,
      ) {
        const { competition_id: competitionId } = yield* getOwnParticipant(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            yield* lockOpenCompetitionShared(competitionId);

            // For update: submit locks this row for no key update before it inserts, so no upload lands between the
            // check and the removal, and one that waited finds the entry gone.
            const row = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select(liveColumns)
                  .from(participants)
                  .where(and(eq(participants.id, id), isNull(participants.deletedAt)))
                  .for("update"),
              () => new ParticipantNotFound(),
            );

            if (row.added_in_advance || (yield* hasParticipantSubmissions(id))) {
              return yield* new EntryLocked({ reason: row.added_in_advance ? "added_in_advance" : "has_submissions" });
            }

            yield* database.query((db) =>
              db
                .update(participants)
                .set({ deletedAt: sql`now()`, guestTokenHash: null })
                .where(eq(participants.id, id)),
            );
          }),
        );

        return { competition_id: competitionId };
      });

      const redeemGuestLink = Effect.fn("LiveParticipants.redeemGuestLink")(function* (token: string) {
        if (!token.startsWith(GUEST_TOKEN_PREFIX)) {
          return yield* new InvalidGuestLink();
        }

        const tokenHash = yield* hashTokenEffect(token);

        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                competition_slug: model.competitions.slug,
                participant: liveColumns,
              })
              .from(participants)
              .innerJoin(model.competitions, eq(model.competitions.id, participants.competitionId))
              .where(
                and(
                  eq(participants.guestTokenHash, tokenHash),
                  isNull(participants.deletedAt),
                  isNull(participants.userId),
                  isNotNull(participants.registeredAt),
                  isNull(model.competitions.deletedAt),
                  isNotNull(model.competitions.publishedAt),
                ),
              ),
          () => new InvalidGuestLink(),
        );

        return {
          competition_id: row.participant.competition_id,
          competition_slug: row.competition_slug,
          participant: row.participant,
        };
      });

      return LiveParticipants.of({
        registerGuestParticipant,
        registerSignedInParticipant,
        listOwnParticipants,
        listOwnEvents,
        getOwnParticipant,
        updateOwnParticipant,
        removeOwnParticipant,
        redeemGuestLink,
      });
    }),
  );
}
