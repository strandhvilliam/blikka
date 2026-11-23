import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionNotFound, CompetitionOpen } from "../competitions/schemas.ts";
import { CompetitionsService } from "../competitions/service.ts";
import type { User } from "../contract.ts";
import { Db, transaction, type Tx } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { lockCompetition } from "../topics/service.ts";
import {
  type DivisionCreate,
  DivisionHasParticipants,
  DivisionNotFound,
  type DivisionUpdate,
  type Division,
} from "./schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";

const { divisions } = model;

const columns = {
  id: divisions.id,
  competition_id: divisions.competitionId,
  name: divisions.name,
  participants: sql<number>`(
    select count(*)::int from ${model.participants}
    where ${model.participants}.division_id = ${divisions}.id and ${model.participants}.deleted_at is null
  )`,
};

const lockUnopened = <E>(tx: Tx, competitionId: string, notFound: E) =>
  Effect.gen(function* () {
    const competition = yield* lockCompetition(tx, competitionId);

    if (!competition) {
      return yield* Effect.fail(notFound);
    }

    if (competition.opened) {
      return yield* new CompetitionOpen();
    }
  });

const findLive = (tx: Tx, id: string) =>
  Effect.gen(function* () {
    const [current] = yield* Effect.promise(() =>
      tx
        .select(columns)
        .from(divisions)
        .where(and(eq(divisions.id, id), isNull(divisions.deletedAt))),
    );

    if (!current) {
      return yield* new DivisionNotFound();
    }

    return current;
  });

export class DivisionsService extends Context.Service<
  DivisionsService,
  {
    readonly list: (caller: User, competitionId?: string) => Effect.Effect<ReadonlyArray<Division>>;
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
      const competitions = yield* CompetitionsService;

      const readable = (caller: User) =>
        and(inArray(divisions.competitionId, competitions.selectReadableIds(caller)), isNull(divisions.deletedAt));

      const list = Effect.fn("DivisionsService.list")(function* (caller: User, competitionId?: string) {
        const filters = [readable(caller)];

        if (competitionId) {
          filters.push(eq(divisions.competitionId, competitionId));
        }

        return yield* Effect.promise(() =>
          db
            .select(columns)
            .from(divisions)
            .where(and(...filters))
            .orderBy(divisions.competitionId, divisions.id),
        );
      });

      const writable = Effect.fn("DivisionsService.writable")(function* (caller: User, id: string) {
        const [found] = yield* Effect.promise(() =>
          db
            .select({ competition_id: divisions.competitionId })
            .from(divisions)
            .where(and(readable(caller), eq(divisions.id, id))),
        );

        if (!found) {
          return yield* new DivisionNotFound();
        }

        yield* competitions
          .writable(caller, found.competition_id)
          .pipe(Effect.catchTag("CompetitionNotFound", () => Effect.fail(new DivisionNotFound())));

        return found.competition_id;
      });

      const create = Effect.fn("DivisionsService.create")(function* (caller: User, input: DivisionCreate) {
        yield* competitions.writable(caller, input.competition_id);

        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            yield* lockUnopened(tx, input.competition_id, new CompetitionNotFound());

            const [created] = yield* Effect.promise(() =>
              tx.insert(divisions).values({ competitionId: input.competition_id, name: input.name }).returning(columns),
            );

            return created!;
          }),
        );
      });

      const update = Effect.fn("DivisionsService.update")(function* (caller: User, id: string, patch: DivisionUpdate) {
        const competitionId = yield* writable(caller, id);

        return yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            yield* lockUnopened(tx, competitionId, new DivisionNotFound());
            yield* findLive(tx, id);

            const [updated] = yield* Effect.promise(() =>
              tx
                .update(divisions)
                .set({ name: patch.name, updatedAt: sql`now()` })
                .where(eq(divisions.id, id))
                .returning(columns),
            );

            return updated!;
          }),
        );
      });

      const remove = Effect.fn("DivisionsService.remove")(function* (caller: User, id: string) {
        const competitionId = yield* writable(caller, id);

        yield* transaction(db, (tx) =>
          Effect.gen(function* () {
            yield* lockUnopened(tx, competitionId, new DivisionNotFound());
            const current = yield* findLive(tx, id);

            if (current.participants > 0) {
              return yield* new DivisionHasParticipants();
            }

            yield* Effect.promise(() =>
              tx
                .update(divisions)
                .set({ deletedAt: sql`now()` })
                .where(eq(divisions.id, id)),
            );
          }),
        );
      });

      return DivisionsService.of({ list, create, update, remove });
    }),
  ).pipe(Layer.provide(CompetitionsService.layer));
}
