import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import { CompetitionNotFound, type CompetitionOpen } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import {
  type Class,
  type ClassCreate,
  ClassHasParticipants,
  ClassNotFound,
  ClassRangeInvalid,
  type ClassUpdate,
} from "./schemas.ts";

const { classes } = model;

const baseColumns = {
  id: classes.id,
  competition_id: classes.competitionId,
  name: classes.name,
  description: classes.description,
  first_position: classes.firstPosition,
  topic_count: classes.topicCount,
  created_at: classes.createdAt,
  updated_at: classes.updatedAt,
};

export class ClassesService extends Context.Service<
  ClassesService,
  {
    readonly list: (
      caller: User,
      query?: { readonly competition_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Class>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Class, ClassNotFound>;
    readonly create: (
      caller: User,
      input: ClassCreate,
    ) => Effect.Effect<Class, PermissionDenied | CompetitionNotFound | CompetitionOpen | ClassRangeInvalid>;
    readonly update: (
      caller: User,
      id: string,
      patch: ClassUpdate,
    ) => Effect.Effect<Class, PermissionDenied | ClassNotFound | CompetitionOpen | ClassRangeInvalid>;
    readonly remove: (
      caller: User,
      id: string,
    ) => Effect.Effect<void, PermissionDenied | ClassNotFound | CompetitionOpen | ClassHasParticipants>;
  }
>()("blikka/classes/ClassesService") {
  static readonly layer = Layer.effect(
    ClassesService,
    Effect.gen(function* () {
      const database = yield* Db;
      const { lockUnopenedCompetition } = yield* CompetitionRepo;
      const { countLiveTopics } = yield* TopicRepo;
      const { recordProgress } = yield* ProgressService;
      const { authorizeCompetition, selectAccessibleCompetitionIds } = yield* PermissionsService;

      const checkRange = Effect.fn("ClassesService.checkRange")(function* (
        competitionId: string,
        firstPosition: number,
        topicCount: number,
      ) {
        const live = yield* countLiveTopics(competitionId);

        if (firstPosition + topicCount - 1 > live) {
          return yield* new ClassRangeInvalid();
        }
      });

      const columns = {
        ...baseColumns,
        participants: database.builder.$count(
          model.participants,
          and(eq(model.participants.classId, classes.id), isNull(model.participants.deletedAt)),
        ),
      };

      const readable = (caller: User) =>
        and(
          inArray(classes.competitionId, selectAccessibleCompetitionIds(caller, "competitions:read")),
          isNull(classes.deletedAt),
        );

      const list = Effect.fn("ClassesService.list")(function* (
        caller: User,
        query?: { readonly competition_id?: string } & PageParams,
      ) {
        const filters = [readable(caller)];

        if (query?.competition_id) {
          filters.push(eq(classes.competitionId, query.competition_id));
        }

        const where = and(...filters);

        return yield* database.paginate(query, {
          count: (db) => db.select({ count: count() }).from(classes).where(where),
          items: (db, { limit, offset }) =>
            db
              .select(columns)
              .from(classes)
              .where(where)
              .orderBy(classes.competitionId, classes.firstPosition, classes.id)
              .limit(limit)
              .offset(offset),
        });
      });

      const get = Effect.fn("ClassesService.get")(function* (caller: User, id: string) {
        return yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(classes)
              .where(and(readable(caller), eq(classes.id, id))),
          () => new ClassNotFound(),
        );
      });

      const writableCompetitionId = Effect.fn("ClassesService.writableCompetitionId")(function* (
        caller: User,
        id: string,
      ) {
        const found = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ competitionId: classes.competitionId })
              .from(classes)
              .where(and(readable(caller), eq(classes.id, id))),
          () => new ClassNotFound(),
        );

        yield* authorizeCompetition(caller, "competitions:write", found.competitionId).pipe(
          Effect.catchTag("CompetitionNotFound", () => Effect.fail(new ClassNotFound())),
        );

        return found.competitionId;
      });

      const create = Effect.fn("ClassesService.create")(function* (caller: User, input: ClassCreate) {
        yield* authorizeCompetition(caller, "competitions:write", input.competition_id);

        return yield* database.transaction(
          Effect.gen(function* () {
            yield* lockUnopenedCompetition(input.competition_id, () => new CompetitionNotFound());
            yield* checkRange(input.competition_id, input.first_position, input.topic_count);

            const created = yield* database.returningOne((db) =>
              db
                .insert(classes)
                .values({
                  competitionId: input.competition_id,
                  name: input.name,
                  description: input.description,
                  firstPosition: input.first_position,
                  topicCount: input.topic_count,
                })
                .returning(baseColumns),
            );

            return { ...created, participants: 0 };
          }),
        );
      });

      const update = Effect.fn("ClassesService.update")(function* (caller: User, id: string, patch: ClassUpdate) {
        const competitionId = yield* writableCompetitionId(caller, id);

        return yield* database.transaction(
          Effect.gen(function* () {
            yield* lockUnopenedCompetition(competitionId, () => new ClassNotFound());

            const current = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select(baseColumns)
                  .from(classes)
                  .where(and(eq(classes.id, id), isNull(classes.deletedAt))),
              () => new ClassNotFound(),
            );

            if (patch.first_position !== undefined || patch.topic_count !== undefined) {
              yield* checkRange(
                competitionId,
                patch.first_position ?? current.first_position,
                patch.topic_count ?? current.topic_count,
              );
            }

            const updated = yield* database.firstRowOrFail(
              (db) =>
                db
                  .update(classes)
                  .set({
                    name: patch.name,
                    description: patch.description,
                    firstPosition: patch.first_position,
                    topicCount: patch.topic_count,
                  })
                  .where(eq(classes.id, id))
                  .returning(columns),
              () => new ClassNotFound(),
            );

            if (patch.first_position !== undefined || patch.topic_count !== undefined) {
              yield* recordProgress(competitionId);
            }

            return updated;
          }),
        );
      });

      const remove = Effect.fn("ClassesService.remove")(function* (caller: User, id: string) {
        const competitionId = yield* writableCompetitionId(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            yield* lockUnopenedCompetition(competitionId, () => new ClassNotFound());

            const current = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select(columns)
                  .from(classes)
                  .where(and(eq(classes.id, id), isNull(classes.deletedAt))),
              () => new ClassNotFound(),
            );

            if (current.participants > 0) {
              return yield* new ClassHasParticipants();
            }

            yield* database.query((db) =>
              db
                .update(classes)
                .set({ deletedAt: sql`now()` })
                .where(eq(classes.id, id)),
            );
          }),
        );
      });

      return ClassesService.of({ list, get, create, update, remove });
    }),
  );
}
