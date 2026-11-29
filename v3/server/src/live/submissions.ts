import { and, eq, isNull, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import type { LiveCaller } from "../auth/LiveSession.ts";
import * as model from "../db/model.ts";
import { dbQuery, firstRow, firstRowOrFail, paginateSlice, transact } from "../kit/db.ts";
import type { PageParams } from "../kit/schemas.ts";
import { saveProgress } from "../participants/progress.ts";
import { availableTopics, topicWindows } from "../topics/availableTopics.ts";
import { listLiveTopics } from "../topics/repository.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import { getOwnParticipant } from "./participants.ts";
import { type LiveParticipant, ParticipantNotFound, TopicNotOpen } from "./schemas.ts";

const { participants, submissions } = model;

const loadProgress = Effect.fn("live.loadProgress")(function* (participant: LiveParticipant, lock = false) {
  const competition = yield* firstRowOrFail(
    (d) => {
      const q = d
        .select({
          opensAt: model.competitions.opensAt,
          closesAt: model.competitions.closesAt,
          topicsInSequence: model.competitions.topicsInSequence,
          minutesPerTopic: model.competitions.minutesPerTopic,
        })
        .from(model.competitions)
        .where(and(eq(model.competitions.id, participant.competition_id), isNull(model.competitions.deletedAt)));

      return lock ? q.for("key share") : q;
    },
    () => new ParticipantNotFound(),
  );

  // For share: waits for a removal or class change on this entry, and reads its live class and registration time.
  const liveParticipant = yield* firstRowOrFail(
    (d) => {
      const q = d
        .select({
          classId: participants.classId,
          createdAt: participants.createdAt,
          registeredAt: participants.registeredAt,
        })
        .from(participants)
        .where(and(eq(participants.id, participant.id), isNull(participants.deletedAt)));

      return lock ? q.for("share") : q;
    },
    () => new ParticipantNotFound(),
  );

  const topics = yield* listLiveTopics(participant.competition_id);

  const submitted = yield* dbQuery((d) =>
    d
      .select({ topicId: submissions.topicId, createdAt: submissions.createdAt })
      .from(submissions)
      .where(eq(submissions.participantId, participant.id)),
  );

  const { classId } = liveParticipant;

  const range = classId
    ? yield* firstRow((d) =>
        d
          .select({ firstPosition: model.classes.firstPosition, topicCount: model.classes.topicCount })
          .from(model.classes)
          .where(and(eq(model.classes.id, classId), isNull(model.classes.deletedAt))),
      )
    : undefined;

  return {
    competition: { ...competition, topics },
    participant: {
      createdAt: liveParticipant.createdAt,
      registeredAt: liveParticipant.registeredAt,
      class: range ?? null,
    },
    submissions: submitted,
  };
});

export const listParticipantTopics = Effect.fn("live.listTopics")(function* (
  caller: LiveCaller["Service"],
  participantId: string,
  page?: PageParams,
) {
  const participant = yield* getOwnParticipant(caller, participantId);
  const { competition, participant: state, submissions: submitted } = yield* loadProgress(participant);

  const topics = availableTopics(competition, state, submitted, new Date());

  return paginateSlice(
    topics.map((topic) => ({
      id: topic.id,
      position: topic.position,
      name: topic.status === "locked" ? null : topic.name,
      status: topic.status,
      opens_at: topic.opensAt,
      closes_at: topic.closesAt,
    })),
    page,
  );
});

export const submitTopic = Effect.fn("live.submit")(function* (
  caller: LiveCaller["Service"],
  participantId: string,
  topicId: string,
) {
  const participant = yield* getOwnParticipant(caller, participantId);

  return yield* transact(
    Effect.gen(function* () {
      // Locks the event row for key share and participant for share: organizer edits wait until the topic is
      // checked, registrations don't, and removals/class changes serialize cleanly with uploads.
      const { competition, participant: state, submissions: submitted } = yield* loadProgress(participant, true);

      const others = submitted.filter((submission) => submission.topicId !== topicId);

      const topic = availableTopics(competition, state, others, new Date()).find((topic) => topic.id === topicId);

      if (!topic) {
        return yield* new TopicNotFound();
      }

      if (topic.status !== "open") {
        return yield* new TopicNotOpen();
      }

      const submission = yield* firstRowOrFail(
        (d) =>
          d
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
        () => new TopicNotFound(),
      );

      const windows = topicWindows(competition, state, [...others, { topicId, createdAt: submission.created_at }]);

      yield* saveProgress([{ id: participantId, windows }]);

      return submission;
    }),
  );
});
