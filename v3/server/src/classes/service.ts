import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionNotFound, CompetitionOpen } from "../competitions/schemas.ts";
import { CompetitionsService } from "../competitions/service.ts";
import type { User } from "../contract.ts";
import { Db, transaction, type Tx } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { recordProgress } from "../participants/progress.ts";
import { countLive, lockCompetition } from "../topics/service.ts";
import {
  ClassHasParticipants,
  ClassNotFound,
  type ClassCreate,
  ClassRangeInvalid,
  type ClassUpdate,
  type Class,
} from "./schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";

const { classes } = model;

const checkRange = (tx: Tx, competitionId: string, firstPosition: number, topicCount: number) =>
  Effect.gen(function* () {
    const live = yield* countLive(tx, competitionId);

    if (firstPosition + topicCount - 1 > live) {
      return yield* new ClassRangeInvalid();
    }
  });

export class ClassesService extends Context.Service<
  ClassesService,
  {
    readonly list: (caller: User, competitionId?: string) => Effect.Effect<ReadonlyArray<Class>>;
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
      const db = yield* Db;
      const competitions = yield* CompetitionsService;

      const columns = {
        id: classes.id,
        competition_id: classes.competitionId,
        name: classes.name,
        description: classes.description,
        first_position: classes.firstPosition,
        topic_count: classes.topicCount,
        participants: db.$count(
          model.participants,
          and(eq(model.participants.classId, classes.id), isNull(model.participants.deletedAt)),
        ),
      };

      const readable = (caller: User) =>
        and(inArray(classes.competitionId, competitions.selectReadableIds(caller)), isNull(classes.deletedAt));

      const list = Effect.fn("ClassesService.list")(function* (caller: User, competitionId?: string) {
        const filters = [readable(caller)];

        if (competitionId) {
          filters.push(eq(classes.competitionId, competitionId));
        }

        return yield* Effect.promise(() =>
          db
            .select(columns)
            .from(classes)
            .where(and(...filters))
            .orderBy(classes.competitionId, classes.firstPosition, classes.id),
        );
      });

      const writable = Effect.fn("ClassesService.writable")(function* (caller: User, id: string) {
        const [found] = yield* Effect.promise(() =>
          db
            .select(columns)
            .from(classes)
            .where(and(readable(caller), eq(classes.id, id))),
        );

        if (!found) {
          return yield* new ClassNotFound();
        }

        yield* competitions
          .writable(caller, found.competition_id)
          .pipe(Effect.catchTag("CompetitionNotFound", () => Effect.fail(new ClassNotFound())));

        return found;
      });

      const create = Effect.fn("ClassesService.create")(function* (caller: User, input: ClassCreate) {
        yield* competitions.writable(caller, input.competition_id);

        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const competition = yield* lockCompetition(tx, input.competition_id);

            if (!competition) {
              return yield* new CompetitionNotFound();
            }

            if (competition.opened) {
              return yield* new CompetitionOpen();
            }

            yield* checkRange(tx, input.competition_id, input.first_position, input.topic_count);

            const [created] = yield* Effect.promise(() =>
              tx
                .insert(classes)
                .values({
                  competitionId: input.competition_id,
                  name: input.name,
                  description: input.description,
                  firstPosition: input.first_position,
                  topicCount: input.topic_count,
                })
                .returning(columns),
            );

            return created!;
          }),
        );
      });

      const update = Effect.fn("ClassesService.update")(function* (caller: User, id: string, patch: ClassUpdate) {
        const { competition_id: competitionId } = yield* writable(caller, id);

        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const competition = yield* lockCompetition(tx, competitionId);

            if (!competition) {
              return yield* new ClassNotFound();
            }

            if (competition.opened) {
              return yield* new CompetitionOpen();
            }

            const [current] = yield* Effect.promise(() =>
              tx
                .select(columns)
                .from(classes)
                .where(and(eq(classes.id, id), isNull(classes.deletedAt))),
            );

            if (!current) {
              return yield* new ClassNotFound();
            }

            if (patch.first_position !== undefined || patch.topic_count !== undefined) {
              yield* checkRange(
                tx,
                competitionId,
                patch.first_position ?? current.first_position,
                patch.topic_count ?? current.topic_count,
              );
            }

            const [updated] = yield* Effect.promise(() =>
              tx
                .update(classes)
                .set({
                  name: patch.name,
                  description: patch.description,
                  firstPosition: patch.first_position,
                  topicCount: patch.topic_count,
                })
                .where(eq(classes.id, id))
                .returning(columns),
            );

            yield* recordProgress(tx, competitionId);

            return updated!;
          }),
        );
      });

      const remove = Effect.fn("ClassesService.remove")(function* (caller: User, id: string) {
        const { competition_id: competitionId } = yield* writable(caller, id);

        yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            const competition = yield* lockCompetition(tx, competitionId);

            if (!competition) {
              return yield* new ClassNotFound();
            }

            if (competition.opened) {
              return yield* new CompetitionOpen();
            }

            const [current] = yield* Effect.promise(() =>
              tx
                .select(columns)
                .from(classes)
                .where(and(eq(classes.id, id), isNull(classes.deletedAt))),
            );

            if (!current) {
              return yield* new ClassNotFound();
            }

            if (current.participants > 0) {
              return yield* new ClassHasParticipants();
            }

            yield* Effect.promise(() =>
              tx
                .update(classes)
                .set({ deletedAt: sql`now()` })
                .where(eq(classes.id, id)),
            );
          }),
        );
      });

      return ClassesService.of({ list, create, update, remove });
    }),
  ).pipe(Layer.provide(CompetitionsService.layer));
}
