import { and, count, eq, exists, gt, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { lockCompetition } from "../competitions/repository.ts";
import { CompetitionNotFound, CompetitionOpen } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { dbQuery, firstRow, firstRowOrFail, paginate, withDb, withTransaction } from "../kit/db.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { recordProgress } from "../participants/progress.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { countLiveTopics, liveTopicsIn } from "./repository.ts";
import {
  LastTopic,
  type Topic,
  TopicHasSubmissions,
  TopicInClassRange,
  TopicNotFound,
  type TopicUpdate,
  TopicWindowInvalid,
} from "./schemas.ts";

const { topics } = model;

const baseColumns = {
  id: topics.id,
  competition_id: topics.competitionId,
  name: topics.name,
  position: topics.position,
  opens_at: topics.opensAt,
  closes_at: topics.closesAt,
  created_at: topics.createdAt,
  updated_at: topics.updatedAt,
};

export class TopicsService extends Context.Service<
  TopicsService,
  {
    readonly list: (
      caller: User,
      query?: { readonly competition_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Topic>>;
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
      const { authorizeCompetition, selectAccessibleCompetitionIds } = yield* PermissionsService;

      const columns = {
        ...baseColumns,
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

      const readable = (caller: User) =>
        and(
          inArray(topics.competitionId, selectAccessibleCompetitionIds(caller, "competitions:read")),
          isNull(topics.deletedAt),
        );

      const list = Effect.fn("TopicsService.list")(function* (
        caller: User,
        query?: { readonly competition_id?: string } & PageParams,
      ) {
        const filters = [readable(caller)];

        if (query?.competition_id) {
          filters.push(eq(topics.competitionId, query.competition_id));
        }

        const where = and(...filters);

        return yield* withDb(
          db,
          paginate(query, {
            count: (d) => d.select({ count: count() }).from(topics).where(where),
            items: (d, { limit, offset }) =>
              d
                .select(columns)
                .from(topics)
                .where(where)
                .orderBy(topics.competitionId, topics.position)
                .limit(limit)
                .offset(offset),
          }),
        );
      });

      const get = Effect.fn("TopicsService.get")(function* (caller: User, id: string) {
        return yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select(columns)
                .from(topics)
                .where(and(readable(caller), eq(topics.id, id))),
            () => new TopicNotFound(),
          ),
        );
      });

      const writableCompetitionId = Effect.fn("TopicsService.writableCompetitionId")(function* (
        caller: User,
        id: string,
      ) {
        const found = yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select({ competitionId: topics.competitionId })
                .from(topics)
                .where(and(readable(caller), eq(topics.id, id))),
            () => new TopicNotFound(),
          ),
        );

        yield* authorizeCompetition(caller, "competitions:write", found.competitionId).pipe(
          Effect.catchTag("CompetitionNotFound", () => Effect.fail(new TopicNotFound())),
        );

        return found.competitionId;
      });

      const create = Effect.fn("TopicsService.create")(function* (caller: User, competitionId: string, name: string) {
        yield* authorizeCompetition(caller, "competitions:write", competitionId);

        return yield* withTransaction(
          db,
          Effect.gen(function* () {
            const competition = yield* lockCompetition(competitionId);

            if (!competition) {
              return yield* new CompetitionNotFound();
            }

            if (competition.opened) {
              return yield* new CompetitionOpen();
            }

            const live = yield* countLiveTopics(competitionId);

            const created = yield* firstRowOrFail(
              (d) =>
                d
                  .insert(topics)
                  .values({ competitionId, name, position: live + 1 })
                  .returning(baseColumns),
              () => new CompetitionNotFound(),
            );

            yield* recordProgress(competitionId);

            return { ...created, submissions: 0 };
          }),
        );
      });

      const update = Effect.fn("TopicsService.update")(function* (caller: User, id: string, patch: TopicUpdate) {
        const competitionId = yield* writableCompetitionId(caller, id);

        return yield* withTransaction(
          db,
          Effect.gen(function* () {
            const competition = yield* lockCompetition(competitionId);

            if (!competition) {
              return yield* new TopicNotFound();
            }

            const current = yield* firstRowOrFail(
              (d) =>
                d
                  .select(baseColumns)
                  .from(topics)
                  .where(and(eq(topics.id, id), isNull(topics.deletedAt))),
              () => new TopicNotFound(),
            );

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
              const live = yield* countLiveTopics(competitionId);
              const from = current.position;
              const to = Math.min(patch.position, live);

              if (to !== from && competition.opened) {
                return yield* new CompetitionOpen();
              }

              if (to < from) {
                yield* dbQuery((d) =>
                  d
                    .update(topics)
                    .set({ position: sql`${topics.position} + 1` })
                    .where(and(liveTopicsIn(competitionId), gte(topics.position, to), lt(topics.position, from))),
                );
              } else if (to > from) {
                yield* dbQuery((d) =>
                  d
                    .update(topics)
                    .set({ position: sql`${topics.position} - 1` })
                    .where(and(liveTopicsIn(competitionId), gt(topics.position, from), lte(topics.position, to))),
                );
              }

              position = to;
            }

            const topic = yield* firstRowOrFail(
              (d) =>
                d
                  .update(topics)
                  .set({
                    name: patch.name,
                    position,
                    opensAt: patch.opens_at,
                    closesAt: patch.closes_at,
                  })
                  .where(eq(topics.id, id))
                  .returning(columns),
              () => new TopicNotFound(),
            );

            yield* recordProgress(competitionId);

            return topic;
          }),
        );
      });

      const remove = Effect.fn("TopicsService.remove")(function* (caller: User, id: string) {
        const competitionId = yield* writableCompetitionId(caller, id);

        yield* withTransaction(
          db,
          Effect.gen(function* () {
            const competition = yield* lockCompetition(competitionId);

            if (!competition) {
              return yield* new TopicNotFound();
            }

            const current = yield* firstRowOrFail(
              (d) =>
                d
                  .select(columns)
                  .from(topics)
                  .where(and(eq(topics.id, id), isNull(topics.deletedAt))),
              () => new TopicNotFound(),
            );

            if (competition.opened) {
              return yield* new CompetitionOpen();
            }

            if (current.submissions > 0) {
              return yield* new TopicHasSubmissions();
            }

            const live = yield* countLiveTopics(competitionId);

            if (competition.publishedAt && live === 1) {
              return yield* new LastTopic();
            }

            const overflowing = yield* firstRow((d) =>
              d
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

            yield* dbQuery((d) =>
              d
                .update(topics)
                .set({ deletedAt: sql`now()` })
                .where(eq(topics.id, id)),
            );

            yield* dbQuery((d) =>
              d
                .update(topics)
                .set({ position: sql`${topics.position} - 1` })
                .where(and(liveTopicsIn(competitionId), gt(topics.position, current.position))),
            );

            yield* recordProgress(competitionId);
          }),
        );
      });

      return TopicsService.of({ list, get, create, update, remove });
    }),
  );
}
