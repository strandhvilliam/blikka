import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { CompetitionNotFound, CompetitionOpen } from "./schemas.ts";

const { competitions } = model;

export type LockedCompetition = {
  readonly slug: string;
  readonly publishedAt: Date | null;
  readonly opensAt: Date | null;
  readonly closesAt: Date | null;
  readonly topicsInSequence: boolean;
  readonly minutesPerTopic: number | null;
  readonly referenceMode: "assigned" | "typed";
  readonly opened: boolean;
};

export type LockedCompetitionForRegistration = {
  readonly id: string;
  readonly referenceMode: "assigned" | "typed";
  readonly publishedAt: Date | null;
  readonly closed: boolean;
};

export type LockedPublishedCompetition = {
  readonly organizationId: string;
  readonly closed: boolean;
  readonly referenceMode: "assigned" | "typed";
};

export class CompetitionRepo extends Context.Service<
  CompetitionRepo,
  {
    readonly lockCompetition: (id: string) => Effect.Effect<LockedCompetition | undefined>;
    readonly lockUnopenedCompetition: <E>(
      id: string,
      onNotFound: () => E,
    ) => Effect.Effect<LockedCompetition, E | CompetitionOpen>;
    readonly lockCompetitionForShare: (id: string) => Effect.Effect<boolean>;
    readonly lockCompetitionForNoKeyUpdate: (id: string) => Effect.Effect<LockedCompetitionForRegistration | undefined>;
    readonly lockPublishedCompetition: <E>(
      id: string,
      onClosed: () => E,
    ) => Effect.Effect<LockedPublishedCompetition, CompetitionNotFound | E>;
    readonly lockPublishedCompetitionForKeyShare: <E>(
      id: string,
      onClosed: () => E,
    ) => Effect.Effect<LockedPublishedCompetition, CompetitionNotFound | E>;
    readonly lockReferenceAllocation: (competitionId: string) => Effect.Effect<void>;
    readonly hasLiveClass: (competitionId: string, classId: string) => Effect.Effect<boolean>;
    readonly hasLiveDivision: (competitionId: string, divisionId: string) => Effect.Effect<boolean>;
  }
>()("blikka/competitions/CompetitionRepo") {
  static readonly layer = Layer.effect(
    CompetitionRepo,
    Effect.gen(function* () {
      const database = yield* Db;

      const lockCompetition = Effect.fn("CompetitionRepo.lockCompetition")(function* (id: string) {
        return yield* database.firstRow((db) =>
          db
            .select({
              slug: competitions.slug,
              publishedAt: competitions.publishedAt,
              opensAt: competitions.opensAt,
              closesAt: competitions.closesAt,
              topicsInSequence: competitions.topicsInSequence,
              minutesPerTopic: competitions.minutesPerTopic,
              referenceMode: competitions.referenceMode,
              opened: sql<boolean>`${competitions.opensAt} is not null and ${competitions.opensAt} <= now()`,
            })
            .from(competitions)
            .where(and(eq(competitions.id, id), isNull(competitions.deletedAt)))
            .for("update"),
        );
      });

      const lockUnopenedCompetition = Effect.fn("CompetitionRepo.lockUnopenedCompetition")(function* <E>(
        id: string,
        onNotFound: () => E,
      ) {
        const competition = yield* lockCompetition(id);

        if (!competition) {
          return yield* Effect.fail(onNotFound());
        }

        if (competition.opened) {
          return yield* new CompetitionOpen();
        }

        return competition;
      });

      const lockCompetitionForShare = Effect.fn("CompetitionRepo.lockCompetitionForShare")(function* (id: string) {
        const row = yield* database.firstRow((db) =>
          db
            .select({ id: competitions.id })
            .from(competitions)
            .where(and(eq(competitions.id, id), isNull(competitions.deletedAt)))
            .for("share"),
        );

        return Boolean(row);
      });

      const lockCompetitionForNoKeyUpdate = Effect.fn("CompetitionRepo.lockCompetitionForNoKeyUpdate")(function* (
        id: string,
      ) {
        return yield* database.firstRow((db) =>
          db
            .select({
              id: competitions.id,
              referenceMode: competitions.referenceMode,
              publishedAt: competitions.publishedAt,
              closed: sql<boolean>`${competitions.closesAt} <= now()`,
            })
            .from(competitions)
            .where(and(eq(competitions.id, id), isNull(competitions.deletedAt)))
            .for("no key update"),
        );
      });

      const lockPublishedWithStrength = <E>(id: string, strength: "no key update" | "key share", onClosed: () => E) =>
        Effect.gen(function* () {
          const competition = yield* database.firstRow((db) =>
            db
              .select({
                organizationId: competitions.organizationId,
                closed: sql<boolean>`${competitions.closesAt} <= now()`,
                referenceMode: competitions.referenceMode,
              })
              .from(competitions)
              .where(and(eq(competitions.id, id), isNull(competitions.deletedAt), isNotNull(competitions.publishedAt)))
              .for(strength),
          );

          if (!competition) {
            return yield* new CompetitionNotFound();
          }

          if (competition.closed) {
            return yield* Effect.fail(onClosed());
          }

          return competition;
        });

      const lockPublishedCompetition = Effect.fn("CompetitionRepo.lockPublishedCompetition")(function* <E>(
        id: string,
        onClosed: () => E,
      ) {
        return yield* lockPublishedWithStrength(id, "no key update", onClosed);
      });

      const lockPublishedCompetitionForKeyShare = Effect.fn("CompetitionRepo.lockPublishedCompetitionForKeyShare")(
        function* <E>(id: string, onClosed: () => E) {
          return yield* lockPublishedWithStrength(id, "key share", onClosed);
        },
      );

      // Transaction-scoped mutex for allocating sequential participant references without holding an exclusive row lock
      // on `competitions` across pre-checks and group lookups. Always acquire after any `competitions` row lock.
      const lockReferenceAllocation = Effect.fn("CompetitionRepo.lockReferenceAllocation")(function* (
        competitionId: string,
      ) {
        yield* database.query((db) =>
          db.execute(sql`select pg_advisory_xact_lock(hashtext('participant_ref'), hashtext(${competitionId}))`),
        );
      });

      const hasLiveClass = Effect.fn("CompetitionRepo.hasLiveClass")(function* (
        competitionId: string,
        classId: string,
      ) {
        const row = yield* database.firstRow((db) =>
          db
            .select({ id: model.classes.id })
            .from(model.classes)
            .where(
              and(
                eq(model.classes.id, classId),
                eq(model.classes.competitionId, competitionId),
                isNull(model.classes.deletedAt),
              ),
            ),
        );

        return Boolean(row);
      });

      const hasLiveDivision = Effect.fn("CompetitionRepo.hasLiveDivision")(function* (
        competitionId: string,
        divisionId: string,
      ) {
        const row = yield* database.firstRow((db) =>
          db
            .select({ id: model.divisions.id })
            .from(model.divisions)
            .where(
              and(
                eq(model.divisions.id, divisionId),
                eq(model.divisions.competitionId, competitionId),
                isNull(model.divisions.deletedAt),
              ),
            ),
        );

        return Boolean(row);
      });

      return CompetitionRepo.of({
        lockCompetition,
        lockUnopenedCompetition,
        lockCompetitionForShare,
        lockCompetitionForNoKeyUpdate,
        lockPublishedCompetition,
        lockPublishedCompetitionForKeyShare,
        lockReferenceAllocation,
        hasLiveClass,
        hasLiveDivision,
      });
    }),
  );
}
