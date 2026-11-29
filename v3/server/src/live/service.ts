import { and, desc, eq, isNotNull, isNull, notExists, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { type LiveCaller, GUEST_TOKEN_PREFIX } from "../auth/LiveSession.ts";
import { hashToken, newToken } from "../auth/tokens.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import type { User } from "../contract.ts";
import { Db, transaction, type Tx } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { ReferenceTaken } from "../participants/schemas.ts";
import { saveProgress } from "../participants/progress.ts";
import { nextReference, ParticipantsService } from "../participants/service.ts";
import { availableTopics, topicWindows } from "../topics/availableTopics.ts";
import { splitName } from "../participants/name.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  AlreadyRegistered,
  ClassRequired,
  DivisionRequired,
  EntryLocked,
  RegistrationClosed,
  type LiveParticipant,
  GuestDetailsRequired,
  ParticipantNotFound,
  ReferenceRequired,
  RegistrationMismatch,
  TopicNotOpen,
  type LiveCompetition,
  type LiveSubmission,
  type LiveTopic,
  type ReferenceState,
} from "./schemas.ts";

const { participants, submissions } = model;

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
  signed_in: sql<boolean>`${participants.userId} is not null`,
  // A row registered with on insert has both set by the same now(); one added in advance was registered later.
  added_in_advance: sql<boolean>`coalesce(${participants.createdAt} < ${participants.registeredAt}, false)`,
};

type RegistrationDetails = {
  first_name?: string | undefined;
  last_name?: string | undefined;
  email?: string | undefined;
  class_id?: string | undefined;
  division_id?: string | undefined;
  reference?: number | undefined;
};

type EntryChanges = {
  first_name?: string | undefined;
  last_name?: string | undefined;
  email?: string | undefined;
  class_id?: string | undefined;
  division_id?: string | undefined;
};

// Locks the competition row against other registrations (not against inserts that only reference it), so two registrations
// at once can't take the same reference.
const lockOpenCompetition = (tx: Tx, competitionId: string) =>
  Effect.gen(function* () {
    const [competition] = yield* Effect.promise(() =>
      tx
        .select({
          closed: sql<boolean>`${model.competitions.closesAt} <= now()`,
          referenceMode: model.competitions.referenceMode,
        })
        .from(model.competitions)
        .where(
          and(
            eq(model.competitions.id, competitionId),
            isNull(model.competitions.deletedAt),
            isNotNull(model.competitions.publishedAt),
          ),
        )
        .for("no key update"),
    );

    if (!competition) {
      return yield* new CompetitionNotFound();
    }

    if (competition.closed) {
      return yield* new RegistrationClosed();
    }

    return competition;
  });

// The number a new participant gets: the next one, or in a typed event the one the participant was given, if no live
// participant has it. In an assigned event someone entering again with the email of a removed entry gets its number
// back, if nobody has taken it since. Runs under lockOpenCompetition.
const referenceFor = (
  tx: Tx,
  competitionId: string,
  mode: "assigned" | "typed",
  reference: number | undefined,
  email: string,
) =>
  Effect.gen(function* () {
    if (mode === "assigned") {
      const live = alias(participants, "live");

      const previous = tx
        .select({ reference: participants.reference })
        .from(participants)
        .where(
          and(
            eq(participants.competitionId, competitionId),
            eq(participants.email, email.toLowerCase()),
            isNotNull(participants.deletedAt),
            notExists(
              tx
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

    const [taken] = yield* Effect.promise(() =>
      tx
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

// The row an organizer added in advance for this email, if nobody has registered with it yet.
const findAdded = (tx: Tx, competitionId: string, email: string) =>
  Effect.promise(() =>
    tx
      .select({
        id: participants.id,
        reference: participants.reference,
        classId: participants.classId,
        divisionId: participants.divisionId,
      })
      .from(participants)
      .where(
        and(
          eq(participants.competitionId, competitionId),
          eq(participants.email, email.toLowerCase()),
          isNull(participants.registeredAt),
          isNull(participants.deletedAt),
        ),
      ),
  ).pipe(Effect.map(([added]) => added));

// Registering with a row added in advance: the organizer's name, number, class and division stay, and the participant
// only picks a class or division the organizer left open.
const claim = (
  tx: Tx,
  competitionId: string,
  added: { id: string; classId: string | null; divisionId: string | null },
  details: RegistrationDetails,
  owner: { userId: string } | { guestTokenHash: string },
) =>
  Effect.gen(function* () {
    const groups = yield* pickGroups(tx, competitionId, {
      ...details,
      class_id: added.classId ?? details.class_id,
      division_id: added.divisionId ?? details.division_id,
    });

    const [claimed] = yield* Effect.promise(() =>
      tx
        .update(participants)
        .set({ ...groups, ...owner, registeredAt: sql`now()`, termsAcceptedAt: sql`now()` })
        .where(eq(participants.id, added.id))
        .returning(liveColumns),
    );

    return claimed!;
  });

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

const pickGroups = (tx: Tx, competitionId: string, details: RegistrationDetails) =>
  Effect.gen(function* () {
    const { classes, divisions } = model;

    // Classes and divisions in one query, as this runs under the registration lock.
    const live = yield* Effect.promise(() =>
      tx
        .select({ id: classes.id, kind: sql<"class" | "division">`'class'` })
        .from(classes)
        .where(and(eq(classes.competitionId, competitionId), isNull(classes.deletedAt)))
        .unionAll(
          tx
            .select({ id: divisions.id, kind: sql<"class" | "division">`'division'` })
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

export class LiveService extends Context.Service<
  LiveService,
  {
    readonly getPublished: (slug: string) => Effect.Effect<LiveCompetition, CompetitionNotFound>;
    readonly register: (
      user: User | null,
      competitionId: string,
      details: RegistrationDetails,
    ) => Effect.Effect<
      { participant: LiveParticipant; guest_token: string | null },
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
    readonly listOwn: (
      caller: LiveCaller["Service"],
      competitionId?: string,
    ) => Effect.Effect<ReadonlyArray<LiveParticipant>>;
    readonly requireParticipantOwner: (
      caller: LiveCaller["Service"],
      id: string,
    ) => Effect.Effect<LiveParticipant, ParticipantNotFound>;
    readonly listTopics: (
      caller: LiveCaller["Service"],
      participantId: string,
    ) => Effect.Effect<ReadonlyArray<LiveTopic>, ParticipantNotFound>;
    readonly submit: (
      caller: LiveCaller["Service"],
      participantId: string,
      topicId: string,
    ) => Effect.Effect<LiveSubmission, ParticipantNotFound | TopicNotFound | TopicNotOpen>;
    readonly update: (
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
    readonly remove: (
      caller: LiveCaller["Service"],
      id: string,
    ) => Effect.Effect<void, ParticipantNotFound | CompetitionNotFound | RegistrationClosed | EntryLocked>;
    readonly referenceState: (
      competitionId: string,
      reference: number,
    ) => Effect.Effect<ReferenceState, CompetitionNotFound>;
  }
>()("blikka/live/LiveService") {
  static readonly layer = Layer.effect(
    LiveService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { claimGuestParticipants } = yield* ParticipantsService;

      const getPublished = Effect.fn("LiveService.getPublished")(function* (slug: string) {
        const [competition] = yield* Effect.promise(() =>
          db
            .select({
              id: model.competitions.id,
              slug: model.competitions.slug,
              name: model.competitions.name,
              description: model.competitions.description,
              organization_name: model.organizations.name,
              topic_count: sql<number>`(
                select count(*)::int from ${model.topics}
                where ${model.topics.competitionId} = ${model.competitions.id} and ${model.topics.deletedAt} is null
              )`,
              time_zone: model.competitions.timeZone,
              opens_at: model.competitions.opensAt,
              closes_at: model.competitions.closesAt,
              reference_prefix: model.competitions.referencePrefix,
              reference_digits: model.competitions.referenceDigits,
              reference_mode: model.competitions.referenceMode,
            })
            .from(model.competitions)
            .innerJoin(model.organizations, eq(model.organizations.id, model.competitions.organizationId))
            .where(
              and(
                eq(model.competitions.slug, slug),
                isNull(model.competitions.deletedAt),
                isNotNull(model.competitions.publishedAt),
              ),
            ),
        );

        if (!competition) {
          return yield* new CompetitionNotFound();
        }

        const classes = yield* Effect.promise(() =>
          db
            .select({
              id: model.classes.id,
              name: model.classes.name,
              description: model.classes.description,
            })
            .from(model.classes)
            .where(and(eq(model.classes.competitionId, competition.id), isNull(model.classes.deletedAt)))
            .orderBy(model.classes.firstPosition, model.classes.id),
        );

        const divisions = yield* Effect.promise(() =>
          db
            .select({ id: model.divisions.id, name: model.divisions.name })
            .from(model.divisions)
            .where(and(eq(model.divisions.competitionId, competition.id), isNull(model.divisions.deletedAt)))
            .orderBy(model.divisions.id),
        );

        return { ...competition, classes, divisions };
      });

      const registerGuest = Effect.fn("LiveService.registerGuest")(function* (
        competitionId: string,
        details: RegistrationDetails,
      ) {
        const { first_name: firstName, last_name: lastName, email } = details;

        if (!email) {
          return yield* new GuestDetailsRequired();
        }

        const token = newToken(GUEST_TOKEN_PREFIX);
        const guestTokenHash = yield* Effect.promise(() => hashToken(token));

        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const { referenceMode } = yield* lockOpenCompetition(tx, competitionId);
            const added = yield* findAdded(tx, competitionId, email);

            // A guest proves an added row is theirs with its number and email together; an email alone can be guessed.
            if (added) {
              if (details.reference === undefined) {
                return yield* new ReferenceRequired();
              }

              if (details.reference !== added.reference) {
                return yield* new RegistrationMismatch();
              }

              const participant = yield* claim(tx, competitionId, added, details, { guestTokenHash });

              return { participant, guest_token: token };
            }

            // The number first: someone claiming an added row with the wrong email sends no name, and should hear that
            // the email and number don't match.
            const reference = yield* referenceFor(tx, competitionId, referenceMode, details.reference, email);

            if (!firstName || !lastName) {
              return yield* new GuestDetailsRequired();
            }

            const groups = yield* pickGroups(tx, competitionId, details);

            const [created] = yield* Effect.promise(() =>
              tx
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
                })
                .onConflictDoNothing()
                .returning(liveColumns),
            );

            if (!created) {
              return yield* new AlreadyRegistered();
            }

            return { participant: created, guest_token: token };
          }),
        );
      });

      const registerSignedIn = Effect.fn("LiveService.registerSignedIn")(function* (
        user: User,
        competitionId: string,
        details: RegistrationDetails,
      ) {
        yield* claimGuestParticipants(user.id);

        // Read before the transaction: its lock holds up every other registration to the event.
        const [verified] = yield* Effect.promise(() =>
          db
            .select({ id: model.user.id })
            .from(model.user)
            .where(and(eq(model.user.id, user.id), eq(model.user.emailVerified, true))),
        );

        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const { referenceMode } = yield* lockOpenCompetition(tx, competitionId);

            const findOwn = Effect.gen(function* () {
              const [own] = yield* Effect.promise(() =>
                tx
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

              return own;
            });

            const mine: Array<SQL> = [eq(participants.userId, user.id)];

            // A verified email is proof enough to take the row an organizer added for it, whatever number was typed.
            if (verified) {
              mine.push(and(eq(participants.email, user.email.toLowerCase()), isNull(participants.registeredAt))!);
            }

            // Their own participant and the row added for them, in one query.
            const rows = yield* Effect.promise(() =>
              tx
                .select({ ...liveColumns, registered_at: participants.registeredAt })
                .from(participants)
                .where(and(eq(participants.competitionId, competitionId), isNull(participants.deletedAt), or(...mine))),
            );

            const existing = rows.find((row) => row.registered_at !== null);

            if (existing) {
              const { registered_at: _, ...participant } = existing;

              return { participant, guest_token: null };
            }

            const added = rows.find((row) => row.registered_at === null);

            if (added) {
              const participant = yield* claim(
                tx,
                competitionId,
                { id: added.id, classId: added.class_id, divisionId: added.division_id },
                details,
                { userId: user.id },
              );

              return { participant, guest_token: null };
            }

            const groups = yield* pickGroups(tx, competitionId, details);
            const reference = yield* referenceFor(tx, competitionId, referenceMode, details.reference, user.email);

            const [created] = yield* Effect.promise(() =>
              tx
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
                })
                .onConflictDoNothing()
                .returning(liveColumns),
            );

            if (created) {
              return { participant: created, guest_token: null };
            }

            const raced = yield* findOwn;

            if (!raced) {
              return yield* new AlreadyRegistered();
            }

            return { participant: raced, guest_token: null };
          }),
        );
      });

      const register = Effect.fn("LiveService.register")(function* (
        user: User | null,
        competitionId: string,
        details: RegistrationDetails,
      ) {
        if (user) {
          return yield* registerSignedIn(user, competitionId, details);
        }

        return yield* registerGuest(competitionId, details);
      });

      const owned = Effect.fn("LiveService.owned")(function* (caller: LiveCaller["Service"]) {
        const { user, guestToken } = caller;
        const owners: Array<SQL> = [];

        if (user) {
          owners.push(eq(participants.userId, user.id));
        }

        if (guestToken) {
          const tokenHash = yield* Effect.promise(() => hashToken(guestToken));
          owners.push(eq(participants.guestTokenHash, tokenHash));
        }

        if (owners.length === 0) {
          return sql`false`;
        }

        return and(isNull(participants.deletedAt), or(...owners));
      });

      const listOwn = Effect.fn("LiveService.listOwn")(function* (
        caller: LiveCaller["Service"],
        competitionId?: string,
      ) {
        const filters = [yield* owned(caller)];

        if (competitionId) {
          filters.push(eq(participants.competitionId, competitionId));
        }

        return yield* Effect.promise(() =>
          db
            .select(liveColumns)
            .from(participants)
            .where(and(...filters))
            .orderBy(participants.id),
        );
      });

      const requireParticipantOwner = Effect.fn("LiveService.requireParticipantOwner")(function* (
        caller: LiveCaller["Service"],
        id: string,
      ) {
        const scope = yield* owned(caller);

        const [row] = yield* Effect.promise(() =>
          db
            .select(liveColumns)
            .from(participants)
            .where(and(scope, eq(participants.id, id))),
        );

        if (!row) {
          return yield* new ParticipantNotFound();
        }

        return row;
      });

      const progress = Effect.fn("LiveService.progress")(function* (
        participant: LiveParticipant,
        tx: Tx | Db["Service"] = db,
        lock = false,
      ) {
        const competitionQuery = tx
          .select({
            opensAt: model.competitions.opensAt,
            closesAt: model.competitions.closesAt,
            topicsInSequence: model.competitions.topicsInSequence,
            minutesPerTopic: model.competitions.minutesPerTopic,
          })
          .from(model.competitions)
          .where(and(eq(model.competitions.id, participant.competition_id), isNull(model.competitions.deletedAt)));

        const [competition] = yield* Effect.promise(() =>
          lock ? competitionQuery.for("key share") : competitionQuery,
        );

        if (!competition) {
          return yield* new ParticipantNotFound();
        }

        const topics = yield* Effect.promise(() =>
          tx
            .select({
              id: model.topics.id,
              position: model.topics.position,
              name: model.topics.name,
              opensAt: model.topics.opensAt,
              closesAt: model.topics.closesAt,
            })
            .from(model.topics)
            .where(and(eq(model.topics.competitionId, participant.competition_id), isNull(model.topics.deletedAt)))
            .orderBy(model.topics.position),
        );

        const submitted = yield* Effect.promise(() =>
          tx
            .select({ topicId: submissions.topicId, createdAt: submissions.createdAt })
            .from(submissions)
            .where(eq(submissions.participantId, participant.id)),
        );

        const classId = participant.class_id;

        const [range] = classId
          ? yield* Effect.promise(() =>
              tx
                .select({ firstPosition: model.classes.firstPosition, topicCount: model.classes.topicCount })
                .from(model.classes)
                .where(eq(model.classes.id, classId)),
            )
          : [];

        return { competition: { ...competition, topics }, class: range ?? null, submissions: submitted };
      });

      const listTopics = Effect.fn("LiveService.listTopics")(function* (
        caller: LiveCaller["Service"],
        participantId: string,
      ) {
        const participant = yield* requireParticipantOwner(caller, participantId);
        const { competition, class: range, submissions } = yield* progress(participant);

        const topics = availableTopics(
          competition,
          { createdAt: participant.created_at, class: range },
          submissions,
          new Date(),
        );

        return topics.map((topic) => ({
          id: topic.id,
          position: topic.position,
          name: topic.status === "locked" ? null : topic.name,
          status: topic.status,
          opens_at: topic.opensAt,
          closes_at: topic.closesAt,
        }));
      });

      const submit = Effect.fn("LiveService.submit")(function* (
        caller: LiveCaller["Service"],
        participantId: string,
        topicId: string,
      ) {
        const participant = yield* requireParticipantOwner(caller, participantId);

        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            // Locks the event row for key share: organizer edits (for update) wait until the topic is checked, but
            // registrations (for no key update) don't.
            const { competition, class: range, submissions: submitted } = yield* progress(participant, tx, true);

            // For share: waits for a removal of this entry, and finds it gone after one.
            const [live] = yield* Effect.promise(() =>
              tx
                .select({ id: participants.id })
                .from(participants)
                .where(and(eq(participants.id, participantId), isNull(participants.deletedAt)))
                .for("share"),
            );

            if (!live) {
              return yield* new ParticipantNotFound();
            }

            const others = submitted.filter((submission) => submission.topicId !== topicId);

            const topic = availableTopics(
              competition,
              { createdAt: participant.created_at, class: range },
              others,
              new Date(),
            ).find((topic) => topic.id === topicId);

            if (!topic) {
              return yield* new TopicNotFound();
            }

            if (topic.status !== "open") {
              return yield* new TopicNotOpen();
            }

            const [submission] = yield* Effect.promise(() =>
              tx
                .insert(submissions)
                .values({ participantId, topicId })
                .onConflictDoUpdate({
                  target: [submissions.participantId, submissions.topicId],
                  set: { updatedAt: sql`now()` },
                })
                .returning({
                  id: submissions.id,
                  participant_id: submissions.participantId,
                  topic_id: submissions.topicId,
                  created_at: submissions.createdAt,
                  updated_at: submissions.updatedAt,
                }),
            );

            const windows = topicWindows(competition, { createdAt: participant.created_at, class: range }, [
              ...others,
              { topicId, createdAt: submission!.created_at },
            ]);

            yield* saveProgress(tx, [{ id: participantId, windows }]);

            return submission!;
          }),
        );
      });

      // Tells someone about to register for a typed event whether their number is free. Says nothing about who has it.
      const referenceState = Effect.fn("LiveService.referenceState")(function* (
        competitionId: string,
        reference: number,
      ) {
        const [competition] = yield* Effect.promise(() =>
          db
            .select({ id: model.competitions.id })
            .from(model.competitions)
            .where(
              and(
                eq(model.competitions.id, competitionId),
                isNull(model.competitions.deletedAt),
                isNotNull(model.competitions.publishedAt),
              ),
            ),
        );

        if (!competition) {
          return yield* new CompetitionNotFound();
        }

        const [taken] = yield* Effect.promise(() =>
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

        if (!taken) {
          return { state: "free" as const };
        }

        return { state: taken.registeredAt ? ("registered" as const) : ("added" as const) };
      });

      // A participant fixing their own registration until the event closes. The number is the crew's to change, the
      // email an account's or an organizer's, and the class picks the topics, so it's fixed once a photo is in.
      const update = Effect.fn("LiveService.update")(function* (
        caller: LiveCaller["Service"],
        id: string,
        changes: EntryChanges,
      ) {
        const { competition_id: competitionId } = yield* requireParticipantOwner(caller, id);

        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            // The lock registering takes, so nobody registers with the new email at the same moment.
            yield* lockOpenCompetition(tx, competitionId);

            // For update: an upload's insert waits on this row, so no photo comes in between the check and the change.
            // shortcut: submit reads the class before its transaction, so an upload sent in the same instant as a class
            // change can still land in the old class's topics; re-read the class under a key share lock in submit if
            // that ever shows up.
            const [row] = yield* Effect.promise(() =>
              tx
                .select(liveColumns)
                .from(participants)
                .where(and(eq(participants.id, id), isNull(participants.deletedAt)))
                .for("update"),
            );

            if (!row) {
              return yield* new ParticipantNotFound();
            }

            const email = changes.email?.toLowerCase();
            const newEmail = email !== undefined && email !== row.email ? email : undefined;
            const newClass = changes.class_id !== row.class_id ? changes.class_id : undefined;
            const newDivision = changes.division_id !== row.division_id ? changes.division_id : undefined;

            // shortcut: a row added in advance keeps its class and division even when the participant picked them
            // while registering, as nothing records who set them; add a column for that if people need to change them.
            if (newEmail !== undefined) {
              if (row.signed_in || row.added_in_advance) {
                return yield* new EntryLocked();
              }

              const [taken] = yield* Effect.promise(() =>
                tx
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
              if (row.added_in_advance) {
                return yield* new EntryLocked();
              }

              const [uploaded] = yield* Effect.promise(() =>
                tx.select({ id: submissions.id }).from(submissions).where(eq(submissions.participantId, id)).limit(1),
              );

              if (uploaded) {
                return yield* new EntryLocked();
              }

              const [found] = yield* Effect.promise(() =>
                tx
                  .select({ id: model.classes.id })
                  .from(model.classes)
                  .where(
                    and(
                      eq(model.classes.id, newClass),
                      eq(model.classes.competitionId, competitionId),
                      isNull(model.classes.deletedAt),
                    ),
                  ),
              );

              if (!found) {
                return yield* new ClassNotFound();
              }
            }

            if (newDivision !== undefined) {
              if (row.added_in_advance) {
                return yield* new EntryLocked();
              }

              const [found] = yield* Effect.promise(() =>
                tx
                  .select({ id: model.divisions.id })
                  .from(model.divisions)
                  .where(
                    and(
                      eq(model.divisions.id, newDivision),
                      eq(model.divisions.competitionId, competitionId),
                      isNull(model.divisions.deletedAt),
                    ),
                  ),
              );

              if (!found) {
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
            const [updated] = yield* Effect.promise(() =>
              tx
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
            );

            return updated!;
          }),
        );
      });

      // A participant starting over removes their own entry, so they can enter again from the beginning. Only before
      // their first upload, as the photos belong to the entry, and never a row an organizer added, which is theirs.
      const remove = Effect.fn("LiveService.remove")(function* (caller: LiveCaller["Service"], id: string) {
        const { competition_id: competitionId } = yield* requireParticipantOwner(caller, id);

        yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            yield* lockOpenCompetition(tx, competitionId);

            // For update: submit locks this row for share before it inserts, so no upload lands between the check and
            // the removal, and one that waited finds the entry gone.
            const [row] = yield* Effect.promise(() =>
              tx
                .select(liveColumns)
                .from(participants)
                .where(and(eq(participants.id, id), isNull(participants.deletedAt)))
                .for("update"),
            );

            if (!row) {
              return yield* new ParticipantNotFound();
            }

            if (row.added_in_advance) {
              return yield* new EntryLocked();
            }

            const [uploaded] = yield* Effect.promise(() =>
              tx.select({ id: submissions.id }).from(submissions).where(eq(submissions.participantId, id)).limit(1),
            );

            if (uploaded) {
              return yield* new EntryLocked();
            }

            yield* Effect.promise(() =>
              tx
                .update(participants)
                .set({ deletedAt: sql`now()` })
                .where(eq(participants.id, id)),
            );
          }),
        );
      });

      return LiveService.of({
        remove,
        getPublished,
        register,
        listOwn,
        requireParticipantOwner,
        listTopics,
        submit,
        update,
        referenceState,
      });
    }),
  ).pipe(Layer.provide(ParticipantsService.layer));
}
