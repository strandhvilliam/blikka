import { and, asc, count, eq, exists, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import type { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { RoundScope, RoundTarget } from "./schemas.ts";

const { ballots, participants, roundEntries, rounds, submissions, topics, votes } = model;

export type RoundEntryRule = {
  readonly competitionId: string;
  readonly target: RoundTarget;
  readonly scope: RoundScope;
  readonly topicId: string | null;
  readonly classId: string | null;
  readonly divisionId: string | null;
};

export type MaterializedCandidate = {
  readonly participantId: string;
  readonly submissionId: string | null;
};

// Shuffles candidates in place using Web Crypto so entry numbers and display order are blind per round.
export const shuffleCandidates = <T>(items: ReadonlyArray<T>): Array<T> => {
  const result = [...items];

  if (result.length <= 1) {
    return result;
  }

  const randomValues = new Uint32Array(result.length);
  crypto.getRandomValues(randomValues);

  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomValues[i]! % (i + 1);
    const tmp = result[i]!;
    result[i] = result[j]!;
    result[j] = tmp;
  }

  return result;
};

const seriesCandidateFilters = (database: Db["Service"], rule: RoundEntryRule) => {
  const filters = [
    eq(participants.competitionId, rule.competitionId),
    isNull(participants.deletedAt),
    isNotNull(participants.registeredAt),
    exists(
      database.builder
        .select({ id: submissions.id })
        .from(submissions)
        .innerJoin(topics, eq(topics.id, submissions.topicId))
        .where(and(eq(submissions.participantId, participants.id), isNull(topics.deletedAt))),
    ),
  ];

  if (rule.classId) {
    filters.push(eq(participants.classId, rule.classId));
  }

  if (rule.divisionId) {
    filters.push(eq(participants.divisionId, rule.divisionId));
  }

  return filters;
};

const photoCandidateFilters = (rule: RoundEntryRule) => {
  const filters = [
    eq(participants.competitionId, rule.competitionId),
    isNull(participants.deletedAt),
    isNull(topics.deletedAt),
  ];

  if (rule.topicId) {
    filters.push(eq(submissions.topicId, rule.topicId));
  }

  if (rule.classId) {
    filters.push(eq(participants.classId, rule.classId));
  }

  if (rule.divisionId) {
    filters.push(eq(participants.divisionId, rule.divisionId));
  }

  return filters;
};

export const queryEligibleCandidates = (database: Db["Service"], rule: RoundEntryRule) =>
  Effect.gen(function* () {
    if (rule.scope === "custom") {
      const empty: Array<MaterializedCandidate> = [];

      return empty;
    }

    if (rule.target === "series") {
      const filters = seriesCandidateFilters(database, rule);

      const rows = yield* database.query((db) =>
        db
          .select({ participantId: participants.id })
          .from(participants)
          .where(and(...filters)),
      );

      return rows.map((row): MaterializedCandidate => ({ participantId: row.participantId, submissionId: null }));
    }

    const filters = photoCandidateFilters(rule);

    const rows = yield* database.query((db) =>
      db
        .select({
          participantId: submissions.participantId,
          submissionId: submissions.id,
        })
        .from(submissions)
        .innerJoin(participants, eq(participants.id, submissions.participantId))
        .innerJoin(topics, eq(topics.id, submissions.topicId))
        .where(and(...filters)),
    );

    return rows.map((row): MaterializedCandidate => ({
      participantId: row.participantId,
      submissionId: row.submissionId,
    }));
  });

export const countEligibleCandidates = (database: Db["Service"], rule: RoundEntryRule) =>
  Effect.gen(function* () {
    if (rule.scope === "custom") {
      return 0;
    }

    if (rule.target === "series") {
      const filters = seriesCandidateFilters(database, rule);

      const row = yield* database.firstRow((db) =>
        db
          .select({ total: count() })
          .from(participants)
          .where(and(...filters)),
      );

      return row?.total ?? 0;
    }

    const filters = photoCandidateFilters(rule);

    const row = yield* database.firstRow((db) =>
      db
        .select({ total: count() })
        .from(submissions)
        .innerJoin(participants, eq(participants.id, submissions.participantId))
        .innerJoin(topics, eq(topics.id, submissions.topicId))
        .where(and(...filters)),
    );

    return row?.total ?? 0;
  });

export const insertShuffledEntries = (
  database: Db["Service"],
  roundId: string,
  candidates: ReadonlyArray<MaterializedCandidate>,
  startingNumber = 1,
) =>
  Effect.gen(function* () {
    if (candidates.length === 0) {
      return 0;
    }

    const shuffled = shuffleCandidates(candidates);

    const values = shuffled.map((candidate, index) => ({
      roundId,
      participantId: candidate.participantId,
      submissionId: candidate.submissionId,
      entryNumber: startingNumber + index,
      position: startingNumber + index,
    }));

    yield* database.query((db) => db.insert(roundEntries).values(values).onConflictDoNothing());

    return values.length;
  });

export const applyVoteRanks = (
  database: Db["Service"],
  updates: ReadonlyArray<{ readonly id: string; readonly rank: number }>,
) =>
  Effect.gen(function* () {
    if (updates.length === 0) {
      return;
    }

    const ordered = [...updates].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    yield* database.query((db) =>
      db.execute(sql`
        update ${votes}
        set rank = v.rank, updated_at = now()
        from unnest(
          ${sql.param(ordered.map((item) => item.id))}::uuid[],
          ${sql.param(ordered.map((item) => item.rank))}::smallint[]
        ) as v(id, rank)
        where ${votes.id} = v.id
      `),
    );
  });

// Compacts 1..k ranks on ranked ballots after an entry is removed so there are no gaps.
export const compactRankedBallotsForRound = (database: Db["Service"], roundId: string) =>
  Effect.gen(function* () {
    const roundRow = yield* database.firstRow((db) =>
      db.select({ ranking: rounds.ranking }).from(rounds).where(eq(rounds.id, roundId)),
    );

    if (roundRow?.ranking !== "ranked") {
      return;
    }

    const ballotRows = yield* database.query((db) =>
      db.select({ id: ballots.id }).from(ballots).where(eq(ballots.roundId, roundId)),
    );

    if (ballotRows.length === 0) {
      return;
    }

    const ballotIds = ballotRows.map((row) => row.id);

    const remainingVotes = yield* database.query((db) =>
      db
        .select({ id: votes.id, ballotId: votes.ballotId, rank: votes.rank })
        .from(votes)
        .where(inArray(votes.ballotId, ballotIds))
        .orderBy(asc(votes.ballotId), sql`${votes.rank} asc nulls last`, asc(votes.createdAt), asc(votes.id)),
    );

    const grouped = new Map<string, Array<{ id: string; rank: number | null }>>();

    for (const vote of remainingVotes) {
      const list = grouped.get(vote.ballotId) ?? [];
      list.push({ id: vote.id, rank: vote.rank });
      grouped.set(vote.ballotId, list);
    }

    const dirtyBallots = [...grouped.entries()].filter(([, list]) =>
      list.some((item, index) => item.rank !== index + 1),
    );

    if (dirtyBallots.length === 0) {
      return;
    }

    const dirtyBallotIds = dirtyBallots.map(([ballotId]) => ballotId);

    const rankUpdates = dirtyBallots.flatMap(([, list]) =>
      list.map((item, index) => ({ id: item.id, rank: index + 1 })),
    );

    yield* database.query((db) =>
      db
        .update(votes)
        .set({ rank: null })
        .where(sql`${votes.ballotId} = any(${sql.param(dirtyBallotIds)}::uuid[])`),
    );

    yield* applyVoteRanks(database, rankUpdates);
  });

export const compactBallotRanks = (database: Db["Service"], ballotId: string) =>
  Effect.gen(function* () {
    const remaining = yield* database.query((db) =>
      db
        .select({ id: votes.id, rank: votes.rank })
        .from(votes)
        .where(eq(votes.ballotId, ballotId))
        .orderBy(sql`${votes.rank} asc nulls last`, asc(votes.createdAt), asc(votes.id)),
    );

    const needsCompact = remaining.some((item, index) => item.rank !== index + 1);

    if (!needsCompact) {
      return;
    }

    yield* database.query((db) => db.update(votes).set({ rank: null }).where(eq(votes.ballotId, ballotId)));

    yield* applyVoteRanks(
      database,
      remaining.map((item, index) => ({ id: item.id, rank: index + 1 })),
    );
  });
