import { and, count, eq, isNull } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as model from "../db/model.ts";
import { dbQuery, firstRow } from "../kit/db.ts";

const { topics } = model;

export const liveTopicsIn = (competitionId: string) =>
  and(eq(topics.competitionId, competitionId), isNull(topics.deletedAt));

export const countLiveTopics = (competitionId: string) =>
  Effect.map(
    firstRow((db) => db.select({ n: count() }).from(topics).where(liveTopicsIn(competitionId))),
    (row) => row?.n ?? 0,
  );

export const hasLiveTopic = (competitionId: string, topicId: string) =>
  Effect.map(
    firstRow((db) =>
      db
        .select({ id: topics.id })
        .from(topics)
        .where(and(eq(topics.id, topicId), liveTopicsIn(competitionId))),
    ),
    Boolean,
  );

export const listLiveTopics = (competitionId: string) =>
  dbQuery((db) =>
    db
      .select({
        id: topics.id,
        position: topics.position,
        name: topics.name,
        opensAt: topics.opensAt,
        closesAt: topics.closesAt,
      })
      .from(topics)
      .where(liveTopicsIn(competitionId))
      .orderBy(topics.position),
  );
