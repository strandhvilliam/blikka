import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { lockUnopenedCompetition } from "../competitions/repository.ts";
import { CompetitionNotFound, type CompetitionOpen } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { dbQuery, firstRowOrFail, withDb, withTransaction } from "../kit/db.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import {
  type Division,
  type DivisionCreate,
  DivisionHasParticipants,
  DivisionNotFound,
  type DivisionUpdate,
} from "./schemas.ts";

const { divisions } = model;

const baseColumns = {
  id: divisions.id,
  competition_id: divisions.competitionId,
  name: divisions.name,
  created_at: divisions.createdAt,
  updated_at: divisions.updatedAt,
};

export class DivisionsService extends Context.Service<
  DivisionsService,
  {
    readonly list: (caller: User, competitionId?: string) => Effect.Effect<ReadonlyArray<Division>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Division, DivisionNotFound>;
    readonly create: (
      caller: User,
      input: DivisionCreate,
    ) => Effect.Effect<Division, PermissionDenied | CompetitionNotFound | CompetitionOpen>;
    readonly update: (
      caller: User,
      id: string,
      patch: DivisionUpdate,
    ) => Effect.Effect<Division, PermissionDenied | DivisionNotFound | CompetitionOpen>;
    readonly remove: (
      caller: User,
      id: string,
    ) => Effect.Effect<void, PermissionDenied | DivisionNotFound | CompetitionOpen | DivisionHasParticipants>;
  }
>()("blikka/divisions/DivisionsService") {
  static readonly layer = Layer.effect(
    DivisionsService,
    Effect.gen(function* () {
      const db = yield* Db;
      const { authorizeCompetition, selectAccessibleCompetitionIds } = yield* PermissionsService;

      const columns = {
        ...baseColumns,
        participants: db.$count(
          model.participants,
          and(eq(model.participants.divisionId, divisions.id), isNull(model.participants.deletedAt)),
        ),
      };

      const readable = (caller: User) =>
        and(
          inArray(divisions.competitionId, selectAccessibleCompetitionIds(caller, "competitions:read")),
          isNull(divisions.deletedAt),
        );

      const list = Effect.fn("DivisionsService.list")(function* (caller: User, competitionId?: string) {
        const filters = [readable(caller)];

        if (competitionId) {
          filters.push(eq(divisions.competitionId, competitionId));
        }

        return yield* withDb(
          db,
          dbQuery((d) =>
            d
              .select(columns)
              .from(divisions)
              .where(and(...filters))
              .orderBy(divisions.competitionId, divisions.id),
          ),
        );
      });

      const get = Effect.fn("DivisionsService.get")(function* (caller: User, id: string) {
        return yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select(columns)
                .from(divisions)
                .where(and(readable(caller), eq(divisions.id, id))),
            () => new DivisionNotFound(),
          ),
        );
      });

      const writableCompetitionId = Effect.fn("DivisionsService.writableCompetitionId")(function* (
        caller: User,
        id: string,
      ) {
        const found = yield* withDb(
          db,
          firstRowOrFail(
            (d) =>
              d
                .select({ competitionId: divisions.competitionId })
                .from(divisions)
                .where(and(readable(caller), eq(divisions.id, id))),
            () => new DivisionNotFound(),
          ),
        );

        yield* authorizeCompetition(caller, "competitions:write", found.competitionId).pipe(
          Effect.catchTag("CompetitionNotFound", () => Effect.fail(new DivisionNotFound())),
        );

        return found.competitionId;
      });

      const create = Effect.fn("DivisionsService.create")(function* (caller: User, input: DivisionCreate) {
        yield* authorizeCompetition(caller, "competitions:write", input.competition_id);

        return yield* withTransaction(
          db,
          Effect.gen(function* () {
            yield* lockUnopenedCompetition(input.competition_id, () => new CompetitionNotFound());

            const created = yield* firstRowOrFail(
              (d) =>
                d
                  .insert(divisions)
                  .values({ competitionId: input.competition_id, name: input.name })
                  .returning(baseColumns),
              () => new CompetitionNotFound(),
            );

            return { ...created, participants: 0 };
          }),
        );
      });

      const update = Effect.fn("DivisionsService.update")(function* (caller: User, id: string, patch: DivisionUpdate) {
        const competitionId = yield* writableCompetitionId(caller, id);

        return yield* withTransaction(
          db,
          Effect.gen(function* () {
            yield* lockUnopenedCompetition(competitionId, () => new DivisionNotFound());

            return yield* firstRowOrFail(
              (d) =>
                d
                  .update(divisions)
                  .set({ name: patch.name })
                  .where(and(eq(divisions.id, id), isNull(divisions.deletedAt)))
                  .returning(columns),
              () => new DivisionNotFound(),
            );
          }),
        );
      });

      const remove = Effect.fn("DivisionsService.remove")(function* (caller: User, id: string) {
        const competitionId = yield* writableCompetitionId(caller, id);

        yield* withTransaction(
          db,
          Effect.gen(function* () {
            yield* lockUnopenedCompetition(competitionId, () => new DivisionNotFound());

            const current = yield* firstRowOrFail(
              (d) =>
                d
                  .select(columns)
                  .from(divisions)
                  .where(and(eq(divisions.id, id), isNull(divisions.deletedAt))),
              () => new DivisionNotFound(),
            );

            if (current.participants > 0) {
              return yield* new DivisionHasParticipants();
            }

            yield* dbQuery((d) =>
              d
                .update(divisions)
                .set({ deletedAt: sql`now()` })
                .where(eq(divisions.id, id)),
            );
          }),
        );
      });

      return DivisionsService.of({ list, get, create, update, remove });
    }),
  );
}
