import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as model from "../db/model.ts";
import { firstRow } from "../kit/db.ts";
import { CompetitionNotFound, CompetitionOpen } from "./schemas.ts";

const { competitions } = model;

export const lockCompetition = (id: string) =>
  firstRow((db) =>
    db
      .select({
        slug: competitions.slug,
        publishedAt: competitions.publishedAt,
        opened: sql<boolean>`${competitions.opensAt} is not null and ${competitions.opensAt} <= now()`,
      })
      .from(competitions)
      .where(and(eq(competitions.id, id), isNull(competitions.deletedAt)))
      .for("update"),
  );

export const lockUnopenedCompetition = <E>(id: string, onNotFound: () => E) =>
  Effect.gen(function* () {
    const competition = yield* lockCompetition(id);

    if (!competition) {
      return yield* Effect.fail(onNotFound());
    }

    if (competition.opened) {
      return yield* new CompetitionOpen();
    }

    return competition;
  });

export const lockCompetitionForNoKeyUpdate = (id: string) =>
  firstRow((db) =>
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

export const lockPublishedCompetition = <E>(id: string, onClosed: () => E) =>
  Effect.gen(function* () {
    const competition = yield* firstRow((db) =>
      db
        .select({
          closed: sql<boolean>`${competitions.closesAt} <= now()`,
          referenceMode: competitions.referenceMode,
        })
        .from(competitions)
        .where(and(eq(competitions.id, id), isNull(competitions.deletedAt), isNotNull(competitions.publishedAt)))
        .for("no key update"),
    );

    if (!competition) {
      return yield* new CompetitionNotFound();
    }

    if (competition.closed) {
      return yield* Effect.fail(onClosed());
    }

    return competition;
  });

export const hasLiveClass = (competitionId: string, classId: string) =>
  Effect.map(
    firstRow((db) =>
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
    ),
    Boolean,
  );

export const hasLiveDivision = (competitionId: string, divisionId: string) =>
  Effect.map(
    firstRow((db) =>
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
    ),
    Boolean,
  );
