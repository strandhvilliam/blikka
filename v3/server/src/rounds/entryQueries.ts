import { and, eq, exists, inArray, isNull, ne, sql, type SQL } from "drizzle-orm";
import type { DrizzleClient } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { RoundTarget } from "./schemas.ts";

export type EntryScope = {
  readonly roundId: string;
  readonly competitionId: string;
  readonly target: RoundTarget;
  readonly topicId: string | null;
  readonly classId: string | null;
  readonly divisionId: string | null;
  readonly entryIds: ReadonlyArray<string> | null;
  readonly excludeParticipantId?: string | null;
};

export const photoEntryFilters = (scope: EntryScope): Array<SQL> => {
  const filters: Array<SQL> = [
    eq(model.participants.competitionId, scope.competitionId),
    isNull(model.participants.deletedAt),
    isNull(model.topics.deletedAt),
  ];

  if (scope.topicId) {
    filters.push(eq(model.submissions.topicId, scope.topicId));
  }

  if (scope.classId) {
    filters.push(eq(model.participants.classId, scope.classId));
  }

  if (scope.divisionId) {
    filters.push(eq(model.participants.divisionId, scope.divisionId));
  }

  if (scope.entryIds) {
    filters.push(inArray(model.submissions.id, [...scope.entryIds]));
  }

  if (scope.excludeParticipantId) {
    filters.push(ne(model.participants.id, scope.excludeParticipantId));
  }

  return filters;
};

export const seriesEntryFilters = (db: DrizzleClient, scope: EntryScope): Array<SQL> => {
  const filters: Array<SQL> = [
    eq(model.participants.competitionId, scope.competitionId),
    isNull(model.participants.deletedAt),
    exists(
      db
        .select({ one: sql`1` })
        .from(model.submissions)
        .innerJoin(model.topics, eq(model.topics.id, model.submissions.topicId))
        .where(and(eq(model.submissions.participantId, model.participants.id), isNull(model.topics.deletedAt))),
    ),
  ];

  if (scope.classId) {
    filters.push(eq(model.participants.classId, scope.classId));
  }

  if (scope.divisionId) {
    filters.push(eq(model.participants.divisionId, scope.divisionId));
  }

  if (scope.entryIds) {
    filters.push(inArray(model.participants.id, [...scope.entryIds]));
  }

  if (scope.excludeParticipantId) {
    filters.push(ne(model.participants.id, scope.excludeParticipantId));
  }

  return filters;
};

export const photoEntryOrder = (roundId: string) => [
  model.topics.position,
  sql`md5(${roundId}::text || '-' || ${model.submissions.id}::text)`,
  model.submissions.id,
];

export const seriesEntryOrder = (roundId: string) => [
  sql`md5(${roundId}::text || '-' || ${model.participants.id}::text)`,
  model.participants.id,
];
