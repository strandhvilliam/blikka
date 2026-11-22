import { and, eq, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { type EntryCaller, GUEST_TOKEN_PREFIX } from "../auth/EntrySession.ts";
import { hashToken, newToken } from "../auth/tokens.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import type { User } from "../contract.ts";
import { Db, transaction, type Tx } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { ParticipantsService } from "../participants/service.ts";
import { availableTopics } from "../topics/availableTopics.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  AlreadyEntered,
  ClassRequired,
  DivisionRequired,
  EntryClosed,
  type EntryParticipant,
  GuestDetailsRequired,
  ParticipantNotFound,
  TopicNotOpen,
} from "./schemas.ts";

const { participants, submissions } = model;

const entryColumns = {
  id: participants.id,
  competition_id: participants.competitionId,
  name: participants.name,
  email: participants.email,
  class_id: participants.classId,
  division_id: participants.divisionId,
  reference: participants.reference,
  created_at: participants.createdAt,
};

type EntryDetails = {
  name?: string | undefined;
  email?: string | undefined;
  class_id?: string | undefined;
  division_id?: string | undefined;
};

// Deleted participants count, so their number is never handed to someone new.
const nextReference = (competitionId: string) =>
  sql<number>`(select coalesce(max(${participants.reference}), 0) + 1 from ${participants} where ${participants.competitionId} = ${competitionId})`;

// Locks the competition row against other entries (not against inserts that only reference it), so two entries
// at once can't take the same reference.
const lockOpenCompetition = (tx: Tx, competitionId: string) =>
  Effect.gen(function* () {
    const [competition] = yield* Effect.promise(() =>
      tx
        .select({ closed: sql<boolean>`${model.competitions.closesAt} <= now()` })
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
      return yield* new EntryClosed();
    }
  });

const pick = <R, N>(live: PromiseLike<Array<{ id: string }>>, id: string | undefined, required: R, notFound: N) =>
  Effect.gen(function* () {
    const rows = yield* Effect.promise(() => live);

    if (rows.length === 0) {
      return null;
    }

    if (!id) {
      return yield* Effect.fail(required);
    }

    if (!rows.some((row) => row.id === id)) {
      return yield* Effect.fail(notFound);
    }

    return id;
  });

const pickGroups = (tx: Tx, competitionId: string, details: EntryDetails) =>
  Effect.gen(function* () {
    const { classes, divisions } = model;

    const classId = yield* pick(
      tx
        .select({ id: classes.id })
        .from(classes)
        .where(and(eq(classes.competitionId, competitionId), isNull(classes.deletedAt))),
      details.class_id,
      new ClassRequired(),
      new ClassNotFound(),
    );

    const divisionId = yield* pick(
      tx
        .select({ id: divisions.id })
        .from(divisions)
        .where(and(eq(divisions.competitionId, competitionId), isNull(divisions.deletedAt))),
      details.division_id,
      new DivisionRequired(),
      new DivisionNotFound(),
    );

    return { classId, divisionId };
  });

export class EntryService extends Context.Service<EntryService>()("blikka/entry/EntryService", {
  make: Effect.gen(function* () {
    const db = yield* Db;
    const { claimGuestEntries } = yield* ParticipantsService;

    const getPublished = Effect.fn("EntryService.getPublished")(function* (slug: string) {
      const [competition] = yield* Effect.promise(() =>
        db
          .select({
            id: model.competitions.id,
            slug: model.competitions.slug,
            name: model.competitions.name,
            description: model.competitions.description,
            time_zone: model.competitions.timeZone,
            opens_at: model.competitions.opensAt,
            closes_at: model.competitions.closesAt,
            reference_prefix: model.competitions.referencePrefix,
            reference_digits: model.competitions.referenceDigits,
          })
          .from(model.competitions)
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

    const enterAsGuest = Effect.fn("EntryService.enterAsGuest")(function* (
      competitionId: string,
      details: EntryDetails,
    ) {
      const { name, email } = details;

      if (!name || !email) {
        return yield* new GuestDetailsRequired();
      }

      const token = newToken(GUEST_TOKEN_PREFIX);
      const guestTokenHash = yield* Effect.promise(() => hashToken(token));

      return yield* transaction(db, (tx) =>
        Effect.gen(function* () {
          yield* lockOpenCompetition(tx, competitionId);
          const groups = yield* pickGroups(tx, competitionId, details);

          const [created] = yield* Effect.promise(() =>
            tx
              .insert(participants)
              .values({
                competitionId,
                ...groups,
                name,
                email: email.toLowerCase(),
                guestTokenHash,
                reference: nextReference(competitionId),
              })
              .onConflictDoNothing()
              .returning(entryColumns),
          );

          if (!created) {
            return yield* new AlreadyEntered();
          }

          return { participant: created, guest_token: token };
        }),
      );
    });

    const enterSignedIn = Effect.fn("EntryService.enterSignedIn")(function* (
      user: User,
      competitionId: string,
      details: EntryDetails,
    ) {
      yield* claimGuestEntries(user.id);

      return yield* transaction(db, (tx) =>
        Effect.gen(function* () {
          yield* lockOpenCompetition(tx, competitionId);

          const findOwn = Effect.gen(function* () {
            const [own] = yield* Effect.promise(() =>
              tx
                .select(entryColumns)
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

          const existing = yield* findOwn;

          if (existing) {
            return { participant: existing, guest_token: null };
          }

          const groups = yield* pickGroups(tx, competitionId, details);

          const [created] = yield* Effect.promise(() =>
            tx
              .insert(participants)
              .values({
                competitionId,
                ...groups,
                userId: user.id,
                name: user.name || user.email,
                email: user.email.toLowerCase(),
                reference: nextReference(competitionId),
              })
              .onConflictDoNothing()
              .returning(entryColumns),
          );

          if (created) {
            return { participant: created, guest_token: null };
          }

          const raced = yield* findOwn;

          if (!raced) {
            return yield* new AlreadyEntered();
          }

          return { participant: raced, guest_token: null };
        }),
      );
    });

    const enter = Effect.fn("EntryService.enter")(function* (
      user: User | null,
      competitionId: string,
      details: EntryDetails,
    ) {
      if (user) {
        return yield* enterSignedIn(user, competitionId, details);
      }

      return yield* enterAsGuest(competitionId, details);
    });

    const owned = Effect.fn("EntryService.owned")(function* (caller: EntryCaller["Service"]) {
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

    const listOwn = Effect.fn("EntryService.listOwn")(function* (
      caller: EntryCaller["Service"],
      competitionId?: string,
    ) {
      const filters = [yield* owned(caller)];

      if (competitionId) {
        filters.push(eq(participants.competitionId, competitionId));
      }

      return yield* Effect.promise(() =>
        db
          .select(entryColumns)
          .from(participants)
          .where(and(...filters))
          .orderBy(participants.id),
      );
    });

    const requireParticipantOwner = Effect.fn("EntryService.requireParticipantOwner")(function* (
      caller: EntryCaller["Service"],
      id: string,
    ) {
      const scope = yield* owned(caller);

      const [row] = yield* Effect.promise(() =>
        db
          .select(entryColumns)
          .from(participants)
          .where(and(scope, eq(participants.id, id))),
      );

      if (!row) {
        return yield* new ParticipantNotFound();
      }

      return row;
    });

    const progress = Effect.fn("EntryService.progress")(function* (
      participant: EntryParticipant,
      tx: Tx | Db["Service"] = db,
    ) {
      const [competition] = yield* Effect.promise(() =>
        tx
          .select({
            opensAt: model.competitions.opensAt,
            closesAt: model.competitions.closesAt,
            topicsInSequence: model.competitions.topicsInSequence,
            minutesPerTopic: model.competitions.minutesPerTopic,
          })
          .from(model.competitions)
          .where(and(eq(model.competitions.id, participant.competition_id), isNull(model.competitions.deletedAt))),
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

    const listTopics = Effect.fn("EntryService.listTopics")(function* (
      caller: EntryCaller["Service"],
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

    const submit = Effect.fn("EntryService.submit")(function* (
      caller: EntryCaller["Service"],
      participantId: string,
      topicId: string,
    ) {
      const participant = yield* requireParticipantOwner(caller, participantId);

      return yield* transaction(db, (tx) =>
        Effect.gen(function* () {
          yield* Effect.promise(() =>
            tx
              .select({ id: model.competitions.id })
              .from(model.competitions)
              .where(eq(model.competitions.id, participant.competition_id))
              .for("share"),
          );

          const { competition, class: range, submissions: submitted } = yield* progress(participant, tx);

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

          return submission!;
        }),
      );
    });

    return { getPublished, enter, listOwn, requireParticipantOwner, listTopics, submit };
  }),
}) {
  static readonly layer = Layer.effect(EntryService, EntryService.make).pipe(Layer.provide(ParticipantsService.layer));
}
