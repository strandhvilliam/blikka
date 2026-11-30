import { and, eq, exists, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { finishesAt, type TopicStatus, type TopicWindow, topicWindows } from "../topics/availableTopics.ts";
import type { ParticipantStatus } from "./schemas.ts";

const { participants } = model;

// Finished means nothing is left to do, so someone who missed a topic still finishes.
export function statusOf(registeredAt: Date | null, topics: ReadonlyArray<TopicStatus>): ParticipantStatus {
  if (!registeredAt) {
    return "not_registered";
  }

  if (!topics.includes("done")) {
    return "not_started";
  }

  if (topics.some((status) => status === "open" || status === "locked")) {
    return "working";
  }

  return "finished";
}

// statusOf, read from the columns recordProgress keeps.
export const storedStatus = (now: Date) =>
  sql<ParticipantStatus>`case
    when ${participants.registeredAt} is null then 'not_registered'
    when ${participants.submissionCount} = 0 then 'not_started'
    when ${participants.finishesAt} <= ${now} then 'finished'
    else 'working'
  end`;

export type ProgressRow = {
  readonly id: string;
  readonly competition_id: string;
  readonly class_id: string | null;
  readonly created_at: Date;
  readonly registered_at: Date | null;
};

export type LoadedProgress = {
  readonly windows: Array<TopicWindow>;
  readonly submissions: Array<{ participantId: string; topicId: string; createdAt: Date }>;
  readonly lastSubmittedAt: Date | null;
};

export class ProgressService extends Context.Service<
  ProgressService,
  {
    readonly loadWindows: (rows: ReadonlyArray<ProgressRow>) => Effect.Effect<Map<string, LoadedProgress>>;
    readonly recordProgress: (competitionId: string) => Effect.Effect<void>;
    readonly saveProgress: (
      entries: ReadonlyArray<{ id: string; windows: ReadonlyArray<TopicWindow> }>,
    ) => Effect.Effect<void>;
  }
>()("blikka/participants/ProgressService") {
  static readonly layer = Layer.effect(
    ProgressService,
    Effect.gen(function* () {
      const database = yield* Db;

      // A handful of queries whatever the number of participants.
      const loadWindows = Effect.fn("ProgressService.loadWindows")(function* (rows: ReadonlyArray<ProgressRow>) {
        if (rows.length === 0) {
          return new Map<string, LoadedProgress>();
        }

        const competitionIds = [...new Set(rows.map((row) => row.competition_id))];
        const classIds = [...new Set(rows.flatMap((row) => (row.class_id ? [row.class_id] : [])))];
        const concurrency = yield* database.concurrency;

        const [competitions, topics, classes, submitted] = yield* Effect.all(
          [
            database.query((db) =>
              db
                .select({
                  id: model.competitions.id,
                  opensAt: model.competitions.opensAt,
                  closesAt: model.competitions.closesAt,
                  topicsInSequence: model.competitions.topicsInSequence,
                  minutesPerTopic: model.competitions.minutesPerTopic,
                })
                .from(model.competitions)
                .where(and(inArray(model.competitions.id, competitionIds), isNull(model.competitions.deletedAt))),
            ),
            database.query((db) =>
              db
                .select({
                  id: model.topics.id,
                  competitionId: model.topics.competitionId,
                  position: model.topics.position,
                  opensAt: model.topics.opensAt,
                  closesAt: model.topics.closesAt,
                })
                .from(model.topics)
                .where(and(inArray(model.topics.competitionId, competitionIds), isNull(model.topics.deletedAt)))
                .orderBy(model.topics.position),
            ),
            classIds.length > 0
              ? database.query((db) =>
                  db
                    .select({
                      id: model.classes.id,
                      firstPosition: model.classes.firstPosition,
                      topicCount: model.classes.topicCount,
                    })
                    .from(model.classes)
                    .where(and(inArray(model.classes.id, classIds), isNull(model.classes.deletedAt))),
                )
              : Effect.succeed([]),
            database.query((db) =>
              db
                .select({
                  participantId: model.submissions.participantId,
                  topicId: model.submissions.topicId,
                  createdAt: model.submissions.createdAt,
                })
                .from(model.submissions)
                .innerJoin(
                  model.topics,
                  and(eq(model.topics.id, model.submissions.topicId), isNull(model.topics.deletedAt)),
                )
                .where(
                  inArray(
                    model.submissions.participantId,
                    rows.map((row) => row.id),
                  ),
                ),
            ),
          ],
          { concurrency },
        );

        const competitionOf = new Map(competitions.map((competition) => [competition.id, competition]));
        const topicsOf = Map.groupBy(topics, (topic) => topic.competitionId);
        const classOf = new Map(classes.map((entry) => [entry.id, entry]));
        const submittedBy = Map.groupBy(submitted, (submission) => submission.participantId);

        return new Map(
          rows.map((row) => {
            const submissions = submittedBy.get(row.id) ?? [];

            const windows = topicWindows(
              { ...competitionOf.get(row.competition_id)!, topics: topicsOf.get(row.competition_id) ?? [] },
              {
                createdAt: row.created_at,
                registeredAt: row.registered_at,
                class: (row.class_id && classOf.get(row.class_id)) || null,
              },
              submissions,
            );

            const lastSubmittedAt = submissions.reduce<Date | null>(
              (last, submission) => (last && last > submission.createdAt ? last : submission.createdAt),
              null,
            );

            return [row.id, { windows, submissions, lastSubmittedAt }];
          }),
        );
      });

      // The write half of recordProgress, for a caller that already has the windows in hand.
      const saveProgress = Effect.fn("ProgressService.saveProgress")(function* (
        entries: ReadonlyArray<{ id: string; windows: ReadonlyArray<TopicWindow> }>,
      ) {
        const ordered = [...entries].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

        const submitted = ordered.map((entry) =>
          entry.windows.flatMap((window) => (window.submitted ? [window.submitted] : [])),
        );

        yield* database.query((db) =>
          db.execute(sql`
            update ${participants}
            set submission_count = v.count, last_submitted_at = v.last, finishes_at = v.finishes
            from unnest(
              ${sql.param(ordered.map((entry) => entry.id))}::uuid[],
              ${sql.param(submitted.map((dates) => dates.length))}::int[],
              ${sql.param(submitted.map((dates) => (dates.length ? new Date(Math.max(...dates.map((date) => date.getTime()))).toISOString() : null)))}::timestamptz[],
              ${sql.param(ordered.map((entry) => finishesAt(entry.windows)?.toISOString() ?? null))}::timestamptz[]
            ) as v(id, count, last, finishes)
            where ${participants.id} = v.id
          `),
        );
      });

      // An organizer's change to the event's or a topic's times calls this in its transaction, for everyone who has
      // submitted; a submission calls saveProgress. Before anyone submits, the column defaults already read as not started.
      const recordProgress = Effect.fn("ProgressService.recordProgress")(function* (competitionId: string) {
        const rows = yield* database.query((db) =>
          db
            .select({
              id: participants.id,
              competition_id: participants.competitionId,
              class_id: participants.classId,
              created_at: participants.createdAt,
              registered_at: participants.registeredAt,
            })
            .from(participants)
            .where(
              and(
                eq(participants.competitionId, competitionId),
                isNull(participants.deletedAt),
                exists(
                  db
                    .select({ id: model.submissions.id })
                    .from(model.submissions)
                    .where(eq(model.submissions.participantId, participants.id)),
                ),
              ),
            ),
        );

        if (rows.length === 0) {
          return;
        }

        const loaded = yield* loadWindows(rows);

        yield* saveProgress(rows.map((row) => ({ id: row.id, windows: loaded.get(row.id)!.windows })));
      });

      return ProgressService.of({ loadWindows, recordProgress, saveProgress });
    }),
  );
}
