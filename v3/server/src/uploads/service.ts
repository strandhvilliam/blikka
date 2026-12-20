import { type ValidationRule } from "@blikka/photos/validate";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { LiveCaller } from "../auth/LiveSession.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { ParticipantNotFound, TopicNotOpen } from "../live/schemas.ts";
import { ownedParticipantsFilter } from "../participants/ParticipantRepo.ts";
import { Storage } from "../storage/Storage.ts";
import {
  availableTopics,
  type ClassRange,
  finishesAt,
  type TopicStatus,
  topicWindows,
} from "../topics/availableTopics.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import { type LiveTopicRow, TopicRepo } from "../topics/TopicRepo.ts";
import { ValidationsService } from "../validations/service.ts";
import { type InspectedPhoto, PhotoInspector } from "./PhotoInspector.ts";
import {
  type CommittedUpload,
  type CommitUploadsPayload,
  type CommitUploadsResponse,
  DuplicateTopics,
  type PrepareUploadsPayload,
  type PrepareUploadsResponse,
  type RejectedUpload,
  UPLOAD_URL_TTL_SECONDS,
  type UploadedPhoto,
} from "./schemas.ts";

const { classes, competitions, participants, photos, submissions } = model;

const INSPECT_CONCURRENCY = 4;

export const photoObjectKey = (competitionId: string, participantId: string, photoId: string) =>
  `photos/${competitionId}/${participantId}/${photoId}`;

const hasDuplicateTopics = (items: ReadonlyArray<{ readonly topic_id: string }>): boolean => {
  const seen = new Set<string>();

  for (const item of items) {
    if (seen.has(item.topic_id)) {
      return true;
    }

    seen.add(item.topic_id);
  }

  return false;
};

type OwnedParticipant = {
  readonly id: string;
  readonly competitionId: string;
  readonly classId: string | null;
  readonly createdAt: Date;
  readonly registeredAt: Date | null;
  readonly timeZone: string;
  readonly opensAt: Date | null;
  readonly closesAt: Date | null;
  readonly topicsInSequence: boolean;
  readonly minutesPerTopic: number | null;
  readonly validationRules: ReadonlyArray<ValidationRule>;
  readonly now: Date;
};

type ProgressSnapshot = {
  readonly competition: {
    readonly opensAt: Date | null;
    readonly closesAt: Date | null;
    readonly topicsInSequence: boolean;
    readonly minutesPerTopic: number | null;
    readonly topics: ReadonlyArray<LiveTopicRow>;
  };
  readonly participant: {
    readonly createdAt: Date;
    readonly registeredAt: Date | null;
    readonly class: ClassRange | null;
  };
  readonly submissions: ReadonlyArray<{ readonly topicId: string; readonly createdAt: Date }>;
  readonly now: Date;
};

type LockedProgressSnapshot = ProgressSnapshot & {
  readonly validationRules: ReadonlyArray<ValidationRule>;
  readonly classId: string | null;
};

const evaluateTopicStatuses = (
  progress: ProgressSnapshot,
  topicIds: ReadonlyArray<string>,
): ReadonlyMap<string, TopicStatus | null> => {
  const { competition, participant, submissions: submitted, now } = progress;

  // Non-sequential competitions have independent topic windows, so one pass gives every topic's open/replaceable state.
  if (!competition.topicsInSequence) {
    const byId = new Map(availableTopics(competition, participant, [], now).map((topic) => [topic.id, topic.status]));

    return new Map(topicIds.map((topicId) => [topicId, byId.get(topicId) ?? null]));
  }

  const statuses = new Map<string, TopicStatus | null>();
  const working = [...submitted];

  for (const topicId of topicIds) {
    const others = working.filter((submission) => submission.topicId !== topicId);
    const topic = availableTopics(competition, participant, others, now).find((entry) => entry.id === topicId);

    if (!topic) {
      statuses.set(topicId, null);
      continue;
    }

    statuses.set(topicId, topic.status);

    if (topic.status === "open" && !working.some((submission) => submission.topicId === topicId)) {
      working.push({ topicId, createdAt: now });
    }
  }

  return statuses;
};

export class UploadsService extends Context.Service<
  UploadsService,
  {
    readonly prepare: (
      caller: LiveCaller["Service"],
      payload: PrepareUploadsPayload,
    ) => Effect.Effect<PrepareUploadsResponse, DuplicateTopics | ParticipantNotFound | TopicNotFound | TopicNotOpen>;
    readonly commit: (
      caller: LiveCaller["Service"],
      payload: CommitUploadsPayload,
    ) => Effect.Effect<CommitUploadsResponse, DuplicateTopics | ParticipantNotFound>;
  }
>()("blikka/uploads/UploadsService") {
  static readonly layer = Layer.effect(
    UploadsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const storage = yield* Storage;
      const inspector = yield* PhotoInspector;
      const { listLiveTopics } = yield* TopicRepo;
      const { persistLoadedFindings } = yield* ValidationsService;

      const loadOwnedParticipant = Effect.fn("UploadsService.loadOwnedParticipant")(function* (
        caller: LiveCaller["Service"],
        participantId: string,
      ): Effect.fn.Return<OwnedParticipant, ParticipantNotFound> {
        const ownership = yield* ownedParticipantsFilter(caller);

        if (!ownership) {
          return yield* new ParticipantNotFound();
        }

        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: participants.id,
                competitionId: participants.competitionId,
                classId: participants.classId,
                createdAt: participants.createdAt,
                registeredAt: participants.registeredAt,
                timeZone: competitions.timeZone,
                opensAt: competitions.opensAt,
                closesAt: competitions.closesAt,
                topicsInSequence: competitions.topicsInSequence,
                minutesPerTopic: competitions.minutesPerTopic,
                validationRules: competitions.validationRules,
                now: sql<string>`clock_timestamp()::text`,
              })
              .from(participants)
              .innerJoin(competitions, eq(competitions.id, participants.competitionId))
              .where(and(ownership, eq(participants.id, participantId), isNull(competitions.deletedAt))),
          () => new ParticipantNotFound(),
        );

        return { ...row, now: new Date(row.now) };
      });

      const loadTopicDetails = Effect.fn("UploadsService.loadTopicDetails")(function* (
        competitionId: string,
        participantId: string,
        classId: string | null,
      ) {
        const concurrency = yield* database.concurrency;

        const [topics, submitted, range] = yield* Effect.all(
          [
            listLiveTopics(competitionId),
            database.query((db) =>
              db
                .select({ topicId: submissions.topicId, createdAt: submissions.createdAt })
                .from(submissions)
                .where(eq(submissions.participantId, participantId)),
            ),
            classId
              ? database.firstRow((db) =>
                  db
                    .select({ firstPosition: classes.firstPosition, topicCount: classes.topicCount })
                    .from(classes)
                    .where(and(eq(classes.id, classId), isNull(classes.deletedAt))),
                )
              : Effect.undefined,
          ],
          { concurrency },
        );

        return { topics, submitted, range: range ?? null };
      });

      const loadLockedProgress = Effect.fn("UploadsService.loadLockedProgress")(function* (
        participant: OwnedParticipant,
      ): Effect.fn.Return<LockedProgressSnapshot, ParticipantNotFound> {
        const competition = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                opensAt: competitions.opensAt,
                closesAt: competitions.closesAt,
                topicsInSequence: competitions.topicsInSequence,
                minutesPerTopic: competitions.minutesPerTopic,
                validationRules: competitions.validationRules,
                now: sql<string>`clock_timestamp()::text`,
              })
              .from(competitions)
              .where(and(eq(competitions.id, participant.competitionId), isNull(competitions.deletedAt)))
              .for("key share"),
          () => new ParticipantNotFound(),
        );

        const liveParticipant = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                classId: participants.classId,
                createdAt: participants.createdAt,
                registeredAt: participants.registeredAt,
              })
              .from(participants)
              .where(and(eq(participants.id, participant.id), isNull(participants.deletedAt)))
              .for("no key update"),
          () => new ParticipantNotFound(),
        );

        const { topics, submitted, range } = yield* loadTopicDetails(
          participant.competitionId,
          participant.id,
          liveParticipant.classId,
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
            class: range,
          },
          submissions: submitted,
          now: new Date(competition.now),
          validationRules: competition.validationRules,
          classId: liveParticipant.classId,
        };
      });

      const prepare = Effect.fn("UploadsService.prepare")(function* (
        caller: LiveCaller["Service"],
        payload: PrepareUploadsPayload,
      ) {
        if (hasDuplicateTopics(payload.items)) {
          return yield* new DuplicateTopics();
        }

        const participant = yield* loadOwnedParticipant(caller, payload.participant_id);

        if (participant.closesAt !== null && participant.closesAt <= participant.now) {
          return yield* new TopicNotOpen();
        }

        const { topics, submitted, range } = yield* loadTopicDetails(
          participant.competitionId,
          participant.id,
          participant.classId,
        );

        const statuses = evaluateTopicStatuses(
          {
            competition: {
              opensAt: participant.opensAt,
              closesAt: participant.closesAt,
              topicsInSequence: participant.topicsInSequence,
              minutesPerTopic: participant.minutesPerTopic,
              topics,
            },
            participant: {
              createdAt: participant.createdAt,
              registeredAt: participant.registeredAt,
              class: range,
            },
            submissions: submitted,
            now: participant.now,
          },
          payload.items.map((item) => item.topic_id),
        );

        for (const item of payload.items) {
          const status = statuses.get(item.topic_id) ?? null;

          if (status === null) {
            return yield* new TopicNotFound();
          }

          if (status !== "open") {
            return yield* new TopicNotOpen();
          }
        }

        const items = yield* Effect.forEach(
          payload.items,
          (item) =>
            Effect.gen(function* () {
              const photoId = crypto.randomUUID();
              const objectKey = photoObjectKey(participant.competitionId, participant.id, photoId);

              const uploadUrl = yield* storage.presignPut({
                key: objectKey,
                contentType: item.content_type,
                expiresIn: UPLOAD_URL_TTL_SECONDS,
              });

              return {
                topic_id: item.topic_id,
                photo_id: photoId,
                upload_url: uploadUrl,
                content_type: item.content_type,
                expires_in: UPLOAD_URL_TTL_SECONDS,
              };
            }),
          { concurrency: 10 },
        );

        return { items };
      });

      const commit = Effect.fn("UploadsService.commit")(function* (
        caller: LiveCaller["Service"],
        payload: CommitUploadsPayload,
      ) {
        if (hasDuplicateTopics(payload.items)) {
          return yield* new DuplicateTopics();
        }

        const participant = yield* loadOwnedParticipant(caller, payload.participant_id);

        if (participant.closesAt !== null && participant.closesAt <= participant.now) {
          return {
            committed: [],
            rejected: payload.items.map((item) => ({
              topic_id: item.topic_id,
              photo_id: item.photo_id,
              reason: "topic_not_open" as const,
            })),
          };
        }

        const requestedPhotoIds = Array.from(new Set(payload.items.map((item) => item.photo_id)));

        const existingRows = yield* database.query((db) =>
          db
            .select({
              id: photos.id,
              content_type: photos.contentType,
              byte_size: photos.byteSize,
              header_hash: photos.headerHash,
              exif: photos.exif,
              created_at: photos.createdAt,
            })
            .from(photos)
            .where(and(eq(photos.participantId, participant.id), inArray(photos.id, requestedPhotoIds))),
        );

        const existingById = new Map<string, UploadedPhoto>(existingRows.map((row) => [row.id, row]));
        const newPhotoIds = requestedPhotoIds.filter((photoId) => !existingById.has(photoId));

        // Inspect newly uploaded files in R2 before opening the DB transaction so row locks never wait on object storage.
        const inspectedEntries = yield* Effect.forEach(
          newPhotoIds,
          (photoId) =>
            inspector
              .inspect(photoObjectKey(participant.competitionId, participant.id, photoId), participant.timeZone)
              .pipe(Effect.map((result) => [photoId, result] as const)),
          { concurrency: INSPECT_CONCURRENCY },
        );

        const inspectedById = new Map<string, InspectedPhoto>();
        const failedById = new Map<string, RejectedUpload["reason"]>();

        const allowedFormatsRule = participant.validationRules.find(
          (rule) => rule.rule === "allowed_formats" && rule.enabled && rule.severity === "error",
        );

        const allowedFormatSet =
          allowedFormatsRule?.rule === "allowed_formats" ? new Set<string>(allowedFormatsRule.formats) : null;

        for (const [photoId, result] of inspectedEntries) {
          if (result.ok) {
            if (allowedFormatSet !== null && !allowedFormatSet.has(result.photo.contentType)) {
              failedById.set(photoId, "format_not_allowed");
            } else {
              inspectedById.set(photoId, result.photo);
            }
          } else {
            failedById.set(photoId, result.reason);
          }
        }

        const rejected: Array<RejectedUpload> = [];
        const candidates: Array<{ readonly topic_id: string; readonly photo_id: string }> = [];

        for (const item of payload.items) {
          const failure = failedById.get(item.photo_id);

          if (failure !== undefined) {
            rejected.push({ topic_id: item.topic_id, photo_id: item.photo_id, reason: failure });
          } else {
            candidates.push(item);
          }
        }

        if (candidates.length === 0) {
          return { committed: [], rejected };
        }

        const { committed, validation } = yield* database.transaction(
          Effect.gen(function* () {
            const progress = yield* loadLockedProgress(participant);
            const { competition, participant: state, submissions: submitted } = progress;

            const statuses = evaluateTopicStatuses(
              progress,
              candidates.map((candidate) => candidate.topic_id),
            );

            const accepted: Array<{ readonly topic_id: string; readonly photo_id: string }> = [];

            for (const candidate of candidates) {
              const status = statuses.get(candidate.topic_id) ?? null;

              if (status === null) {
                rejected.push({
                  topic_id: candidate.topic_id,
                  photo_id: candidate.photo_id,
                  reason: "topic_not_found",
                });

                continue;
              }

              if (status !== "open") {
                rejected.push({
                  topic_id: candidate.topic_id,
                  photo_id: candidate.photo_id,
                  reason: "topic_not_open",
                });

                continue;
              }

              accepted.push(candidate);
            }

            if (accepted.length === 0) {
              const empty: Array<CommittedUpload> = [];

              return { committed: empty, validation: undefined };
            }

            const acceptedNewPhotoIds: Array<string> = [];
            const seenNewPhotos = new Set<string>();

            for (const item of accepted) {
              if (inspectedById.has(item.photo_id) && !seenNewPhotos.has(item.photo_id)) {
                seenNewPhotos.add(item.photo_id);
                acceptedNewPhotoIds.push(item.photo_id);
              }
            }

            const photoById = new Map<string, UploadedPhoto>(existingById);

            if (acceptedNewPhotoIds.length > 0) {
              const rowsToInsert = acceptedNewPhotoIds.map((photoId) => {
                const inspected = inspectedById.get(photoId)!;

                return {
                  id: photoId,
                  participantId: participant.id,
                  objectKey: photoObjectKey(participant.competitionId, participant.id, photoId),
                  contentType: inspected.contentType,
                  byteSize: inspected.byteSize,
                  etag: inspected.etag,
                  headerHash: inspected.headerHash,
                  exif: inspected.exif,
                };
              });

              const insertedPhotos = yield* database.query((db) =>
                db.insert(photos).values(rowsToInsert).onConflictDoNothing().returning({
                  id: photos.id,
                  content_type: photos.contentType,
                  byte_size: photos.byteSize,
                  header_hash: photos.headerHash,
                  exif: photos.exif,
                  created_at: photos.createdAt,
                }),
              );

              for (const stored of insertedPhotos) {
                photoById.set(stored.id, stored);
              }

              const missingPhotoIds = acceptedNewPhotoIds.filter((photoId) => !photoById.has(photoId));

              if (missingPhotoIds.length > 0) {
                const existingConcurrent = yield* database.query((db) =>
                  db
                    .select({
                      id: photos.id,
                      content_type: photos.contentType,
                      byte_size: photos.byteSize,
                      header_hash: photos.headerHash,
                      exif: photos.exif,
                      created_at: photos.createdAt,
                    })
                    .from(photos)
                    .where(and(eq(photos.participantId, participant.id), inArray(photos.id, missingPhotoIds))),
                );

                for (const stored of existingConcurrent) {
                  photoById.set(stored.id, stored);
                }
              }
            }

            const upsertedSubmissions = yield* database.query((db) =>
              db
                .insert(submissions)
                .values(
                  accepted.map((item) => ({
                    participantId: participant.id,
                    topicId: item.topic_id,
                    photoId: item.photo_id,
                  })),
                )
                .onConflictDoUpdate({
                  target: [submissions.participantId, submissions.topicId],
                  set: {
                    photoId: sql`excluded.photo_id`,
                    updatedAt: sql`now()`,
                  },
                })
                .returning({
                  id: submissions.id,
                  topic_id: submissions.topicId,
                  photo_id: submissions.photoId,
                  created_at: submissions.createdAt,
                  updated_at: submissions.updatedAt,
                }),
            );

            const updatedByTopic = new Map(submitted.map((submission) => [submission.topicId, submission.createdAt]));

            for (const submission of upsertedSubmissions) {
              updatedByTopic.set(submission.topic_id, submission.created_at);
            }

            const allSubmissions = Array.from(updatedByTopic, ([topicId, createdAt]) => ({ topicId, createdAt }));
            const windows = topicWindows(competition, state, allSubmissions);
            const submittedDates = windows.flatMap((window) => (window.submitted ? [window.submitted] : []));

            const lastSubmittedAt =
              submittedDates.length > 0 ? new Date(Math.max(...submittedDates.map((date) => date.getTime()))) : null;

            const validationResult = yield* persistLoadedFindings({
              participant: {
                id: participant.id,
                competitionId: participant.competitionId,
                classId: progress.classId,
                createdAt: state.createdAt,
                registeredAt: state.registeredAt,
              },
              competition: {
                opensAt: competition.opensAt,
                closesAt: competition.closesAt,
                topicsInSequence: competition.topicsInSequence,
                minutesPerTopic: competition.minutesPerTopic,
                validationRules: progress.validationRules,
              },
              liveTopics: competition.topics,
              classRange: state.class,
            });

            yield* database.query((db) =>
              db
                .update(participants)
                .set({
                  submissionCount: submittedDates.length,
                  lastSubmittedAt,
                  finishesAt: finishesAt(windows),
                  validationStatus: validationResult.status,
                  validationFlagCount: validationResult.activeFlagCount,
                })
                .where(eq(participants.id, participant.id)),
            );

            const validationSummary = validationResult.summary;

            const submissionByTopic = new Map(
              upsertedSubmissions.map((submission) => [submission.topic_id, submission]),
            );

            const results: Array<CommittedUpload> = [];

            for (const item of accepted) {
              const submission = submissionByTopic.get(item.topic_id);
              const photo = photoById.get(item.photo_id);

              if (submission && photo) {
                results.push({
                  submission_id: submission.id,
                  topic_id: submission.topic_id,
                  photo,
                  created_at: submission.created_at,
                  updated_at: submission.updated_at,
                });
              }
            }

            return { committed: results, validation: validationSummary };
          }),
        );

        return validation !== undefined ? { committed, rejected, validation } : { committed, rejected };
      });

      return UploadsService.of({ prepare, commit });
    }),
  ).pipe(Layer.provide(PhotoInspector.layer));
}
