import { and, eq, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { LiveCaller } from "../auth/LiveSession.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { paginateSlice } from "../kit/pagination.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { MediaService } from "../media/service.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import { SponsorRepo } from "../sponsors/SponsorRepo.ts";
import { availableTopics, topicWindows } from "../topics/availableTopics.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { LiveParticipants } from "./LiveParticipants.ts";
import {
  type LiveParticipant,
  type LiveSubmission,
  type LiveTopic,
  ParticipantNotFound,
  TopicNotOpen,
} from "./schemas.ts";

const { participants, photos, submissions } = model;

export class LiveSubmissions extends Context.Service<
  LiveSubmissions,
  {
    readonly listParticipantTopics: (
      caller: LiveCaller["Service"],
      participantId: string,
      page?: PageParams,
    ) => Effect.Effect<Paginated<LiveTopic>, ParticipantNotFound>;
    readonly submitTopic: (
      caller: LiveCaller["Service"],
      participantId: string,
      topicId: string,
    ) => Effect.Effect<LiveSubmission, ParticipantNotFound | TopicNotFound | TopicNotOpen>;
  }
>()("blikka/live/LiveSubmissions") {
  static readonly layer = Layer.effect(
    LiveSubmissions,
    Effect.gen(function* () {
      const database = yield* Db;
      const media = yield* MediaService;
      const { loadLiveTopicSponsors } = yield* SponsorRepo;
      const { getOwnParticipant } = yield* LiveParticipants;
      const { saveProgress } = yield* ProgressService;
      const { listLiveTopics } = yield* TopicRepo;

      const loadProgress = Effect.fn("LiveSubmissions.loadProgress")(function* (
        participant: LiveParticipant,
        lock = false,
      ) {
        const competition = yield* database.firstRowOrFail(
          (db) => {
            const q = db
              .select({
                opensAt: model.competitions.opensAt,
                closesAt: model.competitions.closesAt,
                topicsInSequence: model.competitions.topicsInSequence,
                minutesPerTopic: model.competitions.minutesPerTopic,
                now: sql<string>`clock_timestamp()::text`,
              })
              .from(model.competitions)
              .where(and(eq(model.competitions.id, participant.competition_id), isNull(model.competitions.deletedAt)));

            return lock ? q.for("key share") : q;
          },
          () => new ParticipantNotFound(),
        );

        // For no key update: serializes uploads for this entry (preventing FOR SHARE -> UPDATE deadlocks in
        // saveProgress) and waits for a removal or class change.
        const liveParticipant = yield* database.firstRowOrFail(
          (db) => {
            const q = db
              .select({
                classId: participants.classId,
                createdAt: participants.createdAt,
                registeredAt: participants.registeredAt,
              })
              .from(participants)
              .where(and(eq(participants.id, participant.id), isNull(participants.deletedAt)));

            return lock ? q.for("no key update") : q;
          },
          () => new ParticipantNotFound(),
        );

        const { classId } = liveParticipant;
        const concurrency = yield* database.concurrency;

        const [topics, submitted, range] = yield* Effect.all(
          [
            listLiveTopics(participant.competition_id),
            database.query((db) =>
              db
                .select({
                  topicId: submissions.topicId,
                  createdAt: submissions.createdAt,
                  photoId: photos.id,
                  objectKey: photos.objectKey,
                  contentType: photos.contentType,
                  byteSize: photos.byteSize,
                  etag: photos.etag,
                  headerHash: photos.headerHash,
                  exif: photos.exif,
                })
                .from(submissions)
                .leftJoin(photos, eq(photos.id, submissions.photoId))
                .where(eq(submissions.participantId, participant.id)),
            ),
            classId
              ? database.firstRow((db) =>
                  db
                    .select({ firstPosition: model.classes.firstPosition, topicCount: model.classes.topicCount })
                    .from(model.classes)
                    .where(and(eq(model.classes.id, classId), isNull(model.classes.deletedAt))),
                )
              : Effect.undefined,
          ],
          { concurrency },
        );

        return {
          competition: {
            opensAt: competition.opensAt,
            closesAt: competition.closesAt,
            topicsInSequence: competition.topicsInSequence,
            minutesPerTopic: competition.minutesPerTopic,
            topics,
          },
          participant: {
            createdAt: liveParticipant.createdAt,
            registeredAt: liveParticipant.registeredAt,
            class: range ?? null,
          },
          submissions: submitted,
          now: new Date(competition.now),
        };
      });

      const listParticipantTopics = Effect.fn("LiveSubmissions.listTopics")(function* (
        caller: LiveCaller["Service"],
        participantId: string,
        page?: PageParams,
      ) {
        const participant = yield* getOwnParticipant(caller, participantId);
        const { competition, participant: state, submissions: submitted, now } = yield* loadProgress(participant);

        const topics = availableTopics(competition, state, submitted, now);
        const sponsorIdByTopic = new Map(competition.topics.map((row) => [row.id, row.sponsorId]));

        const sponsorIdSet = new Set<string>();

        for (const topic of topics) {
          if (topic.status !== "locked") {
            const sponsorId = sponsorIdByTopic.get(topic.id) ?? null;

            if (sponsorId !== null) {
              sponsorIdSet.add(sponsorId);
            }
          }
        }

        const sponsorById = yield* loadLiveTopicSponsors(Array.from(sponsorIdSet));

        const submittedWithPhotos = submitted.filter((row) => row.photoId !== null && row.objectKey !== null);

        const signedPhotoEntries = yield* Effect.forEach(
          submittedWithPhotos,
          (row) =>
            Effect.gen(function* () {
              const [thumbUrl, viewUrl] = yield* Effect.all(
                [media.signUrl("thumb", row.objectKey!), media.signUrl("view", row.objectKey!)],
                { concurrency: 2 },
              );

              return [
                row.topicId,
                {
                  id: row.photoId!,
                  thumb_url: thumbUrl,
                  view_url: viewUrl,
                  content_type: row.contentType!,
                  byte_size: row.byteSize!,
                  etag: row.etag!,
                  header_hash: row.headerHash,
                  exif: row.exif,
                },
              ] as const;
            }),
          { concurrency: 8 },
        );

        const photoByTopic = new Map(signedPhotoEntries);

        return paginateSlice(
          topics.map((topic) => {
            const sponsorId = topic.status === "locked" ? null : (sponsorIdByTopic.get(topic.id) ?? null);

            return {
              id: topic.id,
              position: topic.position,
              name: topic.status === "locked" ? null : topic.name,
              status: topic.status,
              opens_at: topic.opensAt,
              closes_at: topic.closesAt,
              photo: photoByTopic.get(topic.id) ?? null,
              sponsor: sponsorId !== null ? (sponsorById.get(sponsorId) ?? null) : null,
            };
          }),
          page,
        );
      });

      const submitTopic = Effect.fn("LiveSubmissions.submit")(function* (
        caller: LiveCaller["Service"],
        participantId: string,
        topicId: string,
      ) {
        const participant = yield* getOwnParticipant(caller, participantId);

        return yield* database.transaction(
          Effect.gen(function* () {
            // Locks the event row for key share and participant for no key update: organizer edits wait until the
            // topic is checked, registrations don't, and concurrent uploads/edits/removals for this entry serialize.
            const {
              competition,
              participant: state,
              submissions: submitted,
              now,
            } = yield* loadProgress(participant, true);

            const others = submitted.filter((submission) => submission.topicId !== topicId);

            const topic = availableTopics(competition, state, others, now).find((topic) => topic.id === topicId);

            if (!topic) {
              return yield* new TopicNotFound();
            }

            if (topic.status !== "open") {
              return yield* new TopicNotOpen();
            }

            const submission = yield* database.returningOne((db) =>
              db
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

            const windows = topicWindows(competition, state, [
              ...others,
              { topicId, createdAt: submission.created_at },
            ]);

            yield* saveProgress([{ id: participantId, windows }]);

            return submission;
          }),
        );
      });

      return LiveSubmissions.of({ listParticipantTopics, submitTopic });
    }),
  );
}
