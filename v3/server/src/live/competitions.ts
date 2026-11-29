import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import * as model from "../db/model.ts";
import { dbQuery, firstRow, firstRowOrFail } from "../kit/db.ts";
import type { LiveCompetition, ReferenceState } from "./schemas.ts";

export const getPublishedCompetition = Effect.fn("live.getPublishedCompetition")(function* (slug: string) {
  const competition = yield* firstRowOrFail(
    (d) =>
      d
        .select({
          id: model.competitions.id,
          slug: model.competitions.slug,
          name: model.competitions.name,
          description: model.competitions.description,
          organization_name: model.organizations.name,
          topic_count: sql<number>`(
            select count(*)::int from ${model.topics}
            where ${model.topics.competitionId} = ${model.competitions.id} and ${model.topics.deletedAt} is null
          )`,
          time_zone: model.competitions.timeZone,
          opens_at: model.competitions.opensAt,
          closes_at: model.competitions.closesAt,
          reference_prefix: model.competitions.referencePrefix,
          reference_digits: model.competitions.referenceDigits,
          reference_mode: model.competitions.referenceMode,
        })
        .from(model.competitions)
        .innerJoin(model.organizations, eq(model.organizations.id, model.competitions.organizationId))
        .where(
          and(
            eq(model.competitions.slug, slug),
            isNull(model.competitions.deletedAt),
            isNotNull(model.competitions.publishedAt),
          ),
        ),
    () => new CompetitionNotFound(),
  );

  const classes = yield* dbQuery((d) =>
    d
      .select({
        id: model.classes.id,
        name: model.classes.name,
        description: model.classes.description,
      })
      .from(model.classes)
      .where(and(eq(model.classes.competitionId, competition.id), isNull(model.classes.deletedAt)))
      .orderBy(model.classes.firstPosition, model.classes.id),
  );

  const divisions = yield* dbQuery((d) =>
    d
      .select({ id: model.divisions.id, name: model.divisions.name })
      .from(model.divisions)
      .where(and(eq(model.divisions.competitionId, competition.id), isNull(model.divisions.deletedAt)))
      .orderBy(model.divisions.id),
  );

  return { ...competition, classes, divisions } satisfies LiveCompetition;
});

// Tells someone about to register for a typed event whether their number is free. Says nothing about who has it.
export const getReferenceState = Effect.fn("live.getReferenceState")(function* (
  competitionId: string,
  reference: number,
) {
  yield* firstRowOrFail(
    (d) =>
      d
        .select({ id: model.competitions.id })
        .from(model.competitions)
        .where(
          and(
            eq(model.competitions.id, competitionId),
            isNull(model.competitions.deletedAt),
            isNotNull(model.competitions.publishedAt),
          ),
        ),
    () => new CompetitionNotFound(),
  );

  const taken = yield* firstRow((d) =>
    d
      .select({ registeredAt: model.participants.registeredAt })
      .from(model.participants)
      .where(
        and(
          eq(model.participants.competitionId, competitionId),
          eq(model.participants.reference, reference),
          isNull(model.participants.deletedAt),
        ),
      ),
  );

  if (!taken) {
    return { state: "free" as const } satisfies ReferenceState;
  }

  return { state: taken.registeredAt ? ("registered" as const) : ("added" as const) } satisfies ReferenceState;
});
