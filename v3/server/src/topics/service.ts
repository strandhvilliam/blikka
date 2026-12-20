import { and, count, eq, exists, gt, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import { CompetitionNotFound, CompetitionOpen } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import { ValidationsService } from "../validations/service.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { SponsorNotFound } from "../sponsors/schemas.ts";
import { SponsorRepo } from "../sponsors/SponsorRepo.ts";
import { liveTopicsIn, TopicRepo } from "./TopicRepo.ts";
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
  sponsor_id: topics.sponsorId,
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
    ) => Effect.Effect<
      Topic,
      PermissionDenied | TopicNotFound | SponsorNotFound | CompetitionOpen | TopicWindowInvalid
    >;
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
      const database = yield* Db;
      const { lockCompetition } = yield* CompetitionRepo;
      const { existsInOrganization: sponsorExistsInOrg } = yield* SponsorRepo;
      const { countLiveTopics } = yield* TopicRepo;
      const { recordProgress } = yield* ProgressService;
      const { revalidateCompetition } = yield* ValidationsService;
      const { authorizeCompetition, selectAccessibleCompetitionIds } = yield* PermissionsService;

      const columns = {
        ...baseColumns,
        submissions: database.builder.$count(
          model.submissions,
          and(
            eq(model.submissions.topicId, topics.id),
            exists(
              database.builder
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

        return yield* database.paginate(query, {
          count: (db) => db.select({ count: count() }).from(topics).where(where),
          items: (db, { limit, offset }) =>
            db
              .select(columns)
              .from(topics)
              .where(where)
              .orderBy(topics.competitionId, topics.position)
              .limit(limit)
              .offset(offset),
        });
      });

      const get = Effect.fn("TopicsService.get")(function* (caller: User, id: string) {
        return yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(topics)
              .where(and(readable(caller), eq(topics.id, id))),
          () => new TopicNotFound(),
        );
      });

      const writableCompetitionId = Effect.fn("TopicsService.writableCompetitionId")(function* (
        caller: User,
        id: string,
      ) {
        const found = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ competitionId: topics.competitionId })
              .from(topics)
              .where(and(readable(caller), eq(topics.id, id))),
          () => new TopicNotFound(),
        );

        yield* authorizeCompetition(caller, "competitions:write", found.competitionId).pipe(
          Effect.catchTag("CompetitionNotFound", () => Effect.fail(new TopicNotFound())),
        );

        return found.competitionId;
      });

      const create = Effect.fn("TopicsService.create")(function* (caller: User, competitionId: string, name: string) {
        yield* authorizeCompetition(caller, "competitions:write", competitionId);

        return yield* database.transaction(
          Effect.gen(function* () {
            const competition = yield* lockCompetition(competitionId);

            if (!competition) {
              return yield* new CompetitionNotFound();
            }

            if (competition.opened) {
              return yield* new CompetitionOpen();
            }

            const live = yield* countLiveTopics(competitionId);

            const created = yield* database.returningOne((db) =>
              db
                .insert(topics)
                .values({ competitionId, name, position: live + 1 })
                .returning(baseColumns),
            );

            yield* recordProgress(competitionId);

            return { ...created, submissions: 0 };
          }),
        );
      });

      const update = Effect.fn("TopicsService.update")(function* (caller: User, id: string, patch: TopicUpdate) {
        const competitionId = yield* writableCompetitionId(caller, id);

        return yield* database.transaction(
          Effect.gen(function* () {
            const competition = yield* lockCompetition(competitionId);

            if (!competition) {
              return yield* new TopicNotFound();
            }

            const current = yield* database.firstRowOrFail(
              (db) =>
                db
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

            if (patch.sponsor_id !== undefined && patch.sponsor_id !== null) {
              const sponsorId = patch.sponsor_id;

              const compRow = yield* database.firstRowOrFail(
                (db) =>
                  db
                    .select({ organizationId: model.competitions.organizationId })
                    .from(model.competitions)
                    .where(eq(model.competitions.id, competitionId)),
                () => new TopicNotFound(),
              );

              const sponsorExists = yield* sponsorExistsInOrg(sponsorId, compRow.organizationId);

              if (!sponsorExists) {
                return yield* new SponsorNotFound();
              }
            }

            const movePosition = (requestedPosition: number) =>
              Effect.gen(function* () {
                const live = yield* countLiveTopics(competitionId);
                const from = current.position;
                const to = Math.min(requestedPosition, live);

                if (to !== from && competition.opened) {
                  return yield* new CompetitionOpen();
                }

                if (to < from) {
                  yield* database.query((db) =>
                    db
                      .update(topics)
                      .set({ position: sql`${topics.position} + 1` })
                      .where(and(liveTopicsIn(competitionId), gte(topics.position, to), lt(topics.position, from))),
                  );
                } else if (to > from) {
                  yield* database.query((db) =>
                    db
                      .update(topics)
                      .set({ position: sql`${topics.position} - 1` })
                      .where(and(liveTopicsIn(competitionId), gt(topics.position, from), lte(topics.position, to))),
                  );
                }

                return to;
              });

            const position = patch.position === undefined ? undefined : yield* movePosition(patch.position);

            const topic = yield* database.firstRowOrFail(
              (db) =>
                db
                  .update(topics)
                  .set({
                    name: patch.name,
                    sponsorId: patch.sponsor_id,
                    position,
                    opensAt: patch.opens_at,
                    closesAt: patch.closes_at,
                  })
                  .where(eq(topics.id, id))
                  .returning(columns),
              () => new TopicNotFound(),
            );

            if (patch.opens_at !== undefined || patch.closes_at !== undefined || patch.position !== undefined) {
              yield* recordProgress(competitionId);
              yield* revalidateCompetition(competitionId);
            }

            return topic;
          }),
        );
      });

      const remove = Effect.fn("TopicsService.remove")(function* (caller: User, id: string) {
        const competitionId = yield* writableCompetitionId(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            const competition = yield* lockCompetition(competitionId);

            if (!competition) {
              return yield* new TopicNotFound();
            }

            const current = yield* database.firstRowOrFail(
              (db) =>
                db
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

            const overflowing = yield* database.firstRow((db) =>
              db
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

            yield* database.query((db) =>
              db
                .update(topics)
                .set({ deletedAt: sql`now()` })
                .where(eq(topics.id, id)),
            );

            yield* database.query((db) =>
              db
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
