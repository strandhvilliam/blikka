import { and, count, eq, exists, gt, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionNotFound, CompetitionOpen } from "../competitions/schemas.ts";
import { CompetitionsService } from "../competitions/service.ts";
import type { User } from "../contract.ts";
import { Db, transaction, type Tx } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { recordProgress } from "../participants/progress.ts";
import {
  LastTopic,
  TopicHasSubmissions,
  TopicInClassRange,
  TopicNotFound,
  type TopicUpdate,
  TopicWindowInvalid,
  type Topic,
} from "./schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";

const { topics } = model;

const liveIn = (competitionId: string) => and(eq(topics.competitionId, competitionId), isNull(topics.deletedAt));

export const lockCompetition = (tx: Tx, id: string) =>
  Effect.gen(function* () {
    const [competition] = yield* Effect.promise(() =>
      tx
        .select({
          publishedAt: model.competitions.publishedAt,
          opened: sql<boolean>`${model.competitions.opensAt} is not null and ${model.competitions.opensAt} <= now()`,
        })
        .from(model.competitions)
        .where(and(eq(model.competitions.id, id), isNull(model.competitions.deletedAt)))
        .for("update"),
    );

    return competition;
  });

export const countLive = (tx: Tx, competitionId: string) =>
  Effect.gen(function* () {
    const [row] = yield* Effect.promise(() => tx.select({ n: count() }).from(topics).where(liveIn(competitionId)));

    return row!.n;
  });

export class TopicsService extends Context.Service<
  TopicsService,
  {
    readonly list: (caller: User, competitionId?: string) => Effect.Effect<ReadonlyArray<Topic>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Topic, TopicNotFound>;
    readonly create: (
      caller: User,
      competitionId: string,
      name: string,
    ) => Effect.Effect<Topic, PermissionDenied | CompetitionNotFound | CompetitionOpen>;
    readonly update: (
      caller: User,
      id: string,
      patch: TopicUpdate,
    ) => Effect.Effect<Topic, PermissionDenied | TopicNotFound | CompetitionOpen | TopicWindowInvalid>;
    readonly remove: (
      caller: User,
      id: string,
    ) => Effect.Effect<
      void,
      PermissionDenied | TopicNotFound | CompetitionOpen | TopicHasSubmissions | LastTopic | TopicInClassRange
    >;
  }
>()("blikka/topics/TopicsService") {
  static readonly layer = Layer.effect(
    TopicsService,
    Effect.gen(function* () {
      const db = yield* Db;
      const competitions = yield* CompetitionsService;

      const columns = {
        id: topics.id,
        competition_id: topics.competitionId,
        name: topics.name,
        position: topics.position,
        opens_at: topics.opensAt,
        closes_at: topics.closesAt,
        submissions: db.$count(
          model.submissions,
          and(
            eq(model.submissions.topicId, topics.id),
            exists(
              db
                .select({ one: sql`1` })
                .from(model.participants)
                .where(
                  and(eq(model.participants.id, model.submissions.participantId), isNull(model.participants.deletedAt)),
                ),
            ),
          ),
        ),
      };

      const liveTopic = (tx: Tx, id: string) =>
        Effect.gen(function* () {
          const [topic] = yield* Effect.promise(() =>
            tx
              .select(columns)
              .from(topics)
              .where(and(eq(topics.id, id), isNull(topics.deletedAt))),
          );

          return topic;
        });

      const readable = (caller: User) =>
        and(inArray(topics.competitionId, competitions.selectReadableIds(caller)), isNull(topics.deletedAt));

      const list = Effect.fn("TopicsService.list")(function* (caller: User, competitionId?: string) {
        const filters = [readable(caller)];

        if (competitionId) {
          filters.push(eq(topics.competitionId, competitionId));
        }

        return yield* Effect.promise(() =>
          db
            .select(columns)
            .from(topics)
            .where(and(...filters))
            .orderBy(topics.competitionId, topics.position),
        );
      });

      const get = Effect.fn("TopicsService.get")(function* (caller: User, id: string) {
        const [topic] = yield* Effect.promise(() =>
          db
            .select(columns)
            .from(topics)
            .where(and(readable(caller), eq(topics.id, id))),
        );

        if (!topic) {
          return yield* new TopicNotFound();
        }

        return topic;
      });

      const writable = Effect.fn("TopicsService.writable")(function* (caller: User, id: string) {
        const topic = yield* get(caller, id);
        yield* competitions
          .writable(caller, topic.competition_id)
          .pipe(Effect.catchTag("CompetitionNotFound", () => Effect.fail(new TopicNotFound())));

        return topic;
      });

      const create = Effect.fn("TopicsService.create")(function* (caller: User, competitionId: string, name: string) {
        yield* competitions.writable(caller, competitionId);

        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const competition = yield* lockCompetition(tx, competitionId);

            if (!competition) {
              return yield* new CompetitionNotFound();
            }

            if (competition.opened) {
              return yield* new CompetitionOpen();
            }

            const live = yield* countLive(tx, competitionId);

            const [topic] = yield* Effect.promise(() =>
              tx
                .insert(topics)
                .values({ competitionId, name, position: live + 1 })
                .returning(columns),
            );

            yield* recordProgress(tx, competitionId);

            return topic!;
          }),
        );
      });

      const update = Effect.fn("TopicsService.update")(function* (caller: User, id: string, patch: TopicUpdate) {
        const { competition_id: competitionId } = yield* writable(caller, id);

        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const competition = yield* lockCompetition(tx, competitionId);

            if (!competition) {
              return yield* new TopicNotFound();
            }

            const current = yield* liveTopic(tx, id);

            if (!current) {
              return yield* new TopicNotFound();
            }

            const opensAt = patch.opens_at === undefined ? current.opens_at : patch.opens_at;
            const closesAt = patch.closes_at === undefined ? current.closes_at : patch.closes_at;

            if (opensAt && closesAt && closesAt <= opensAt) {
              return yield* new TopicWindowInvalid();
            }

            if (competition.opened && patch.name !== undefined && patch.name !== current.name) {
              return yield* new CompetitionOpen();
            }

            let position: number | undefined;

            if (patch.position !== undefined) {
              const live = yield* countLive(tx, competitionId);
              const from = current.position;
              const to = Math.min(patch.position, live);

              if (to !== from && competition.opened) {
                return yield* new CompetitionOpen();
              }

              if (to < from) {
                yield* Effect.promise(() =>
                  tx
                    .update(topics)
                    .set({ position: sql`${topics.position} + 1` })
                    .where(and(liveIn(competitionId), gte(topics.position, to), lt(topics.position, from))),
                );
              } else if (to > from) {
                yield* Effect.promise(() =>
                  tx
                    .update(topics)
                    .set({ position: sql`${topics.position} - 1` })
                    .where(and(liveIn(competitionId), gt(topics.position, from), lte(topics.position, to))),
                );
              }

              position = to;
            }

            const [topic] = yield* Effect.promise(() =>
              tx
                .update(topics)
                .set({
                  name: patch.name,
                  position,
                  opensAt: patch.opens_at,
                  closesAt: patch.closes_at,
                })
                .where(eq(topics.id, id))
                .returning(columns),
            );

            yield* recordProgress(tx, competitionId);

            return topic!;
          }),
        );
      });

      const remove = Effect.fn("TopicsService.remove")(function* (caller: User, id: string) {
        const { competition_id: competitionId } = yield* writable(caller, id);
        yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const competition = yield* lockCompetition(tx, competitionId);

            if (!competition) {
              return yield* new TopicNotFound();
            }

            const current = yield* liveTopic(tx, id);

            if (!current) {
              return yield* new TopicNotFound();
            }

            if (competition.opened) {
              return yield* new CompetitionOpen();
            }

            if (current.submissions > 0) {
              return yield* new TopicHasSubmissions();
            }

            const live = yield* countLive(tx, competitionId);

            if (competition.publishedAt && live === 1) {
              return yield* new LastTopic();
            }

            const [overflowing] = yield* Effect.promise(() =>
              tx
                .select({ id: model.classes.id })
                .from(model.classes)
                .where(
                  and(
                    eq(model.classes.competitionId, competitionId),
                    isNull(model.classes.deletedAt),
                    gte(sql`${model.classes.firstPosition} + ${model.classes.topicCount} - 1`, live),
                  ),
                )
                .limit(1),
            );

            if (overflowing) {
              return yield* new TopicInClassRange();
            }

            yield* Effect.promise(() =>
              tx
                .update(topics)
                .set({ deletedAt: sql`now()` })
                .where(eq(topics.id, id)),
            );
            yield* Effect.promise(() =>
              tx
                .update(topics)
                .set({ position: sql`${topics.position} - 1` })
                .where(and(liveIn(competitionId), gt(topics.position, current.position))),
            );
            yield* recordProgress(tx, competitionId);
          }),
        );
      });

      return TopicsService.of({ list, get, create, update, remove });
    }),
  ).pipe(Layer.provide(CompetitionsService.layer));
}
