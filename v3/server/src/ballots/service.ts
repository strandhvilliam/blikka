import { and, count, eq, inArray, isNull, ne, notExists, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { BallotCaller } from "../auth/BallotSession.ts";
import { hashTokenEffect } from "../auth/tokens.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { ownedParticipantsFilter } from "../participants/ParticipantRepo.ts";
import {
  type EntryScope,
  photoEntryFilters,
  photoEntryOrder,
  seriesEntryFilters,
  seriesEntryOrder,
} from "../rounds/entryQueries.ts";
import type { RoundRanking, RoundTarget, VoterKind } from "../rounds/schemas.ts";
import {
  type Ballot,
  type BallotDetail,
  type BallotEntry,
  BallotIncomplete,
  BallotNotFound,
  type BallotPhoto,
  type BallotStar,
  BallotSubmitted,
  EntryNotFound,
  RoundNotOpen,
  type Vote,
  type VoteInput,
  VoteInvalid,
  VoteLimitReached,
  type VoteList,
} from "./schemas.ts";

const { ballots, ballotStars, classes, divisions, jurors, participants, rounds, submissions, topics, votes } = model;

type Row = {
  id: string;
  jurorId: string | null;
  participantId: string | null;
  roundId: string;
  target: RoundTarget;
  voters: VoterKind;
  shortlistSize: number;
  ranking: RoundRanking;
  sourceRoundId: string | null;
  roundTopicId: string | null;
  roundClassId: string | null;
  roundDivisionId: string | null;
  ballotTopicId: string | null;
  ballotClassId: string | null;
  ballotDivisionId: string | null;
  topicName: string | null;
  topicPosition: number | null;
  className: string | null;
  divisionName: string | null;
  entryIds: Array<string> | null;
  opensAt: Date | null;
  closesAt: Date | null;
  opened: boolean;
  competitionId: string;
  competitionName: string;
  timeZone: string;
  votes: number;
  submittedAt: Date | null;
};

const effectiveTopicId = (row: Pick<Row, "ballotTopicId" | "roundTopicId">) => row.ballotTopicId ?? row.roundTopicId;
const effectiveClassId = (row: Pick<Row, "ballotClassId" | "roundClassId">) => row.ballotClassId ?? row.roundClassId;

const effectiveDivisionId = (row: Pick<Row, "ballotDivisionId" | "roundDivisionId">) =>
  row.ballotDivisionId ?? row.roundDivisionId;

const toBallot = (row: Row): Ballot => ({
  id: row.id,
  round_id: row.roundId,
  target: row.target,
  voters: row.voters,
  shortlist_size: row.shortlistSize,
  ranking: row.ranking,
  source_round_id: row.sourceRoundId,
  topic_id: effectiveTopicId(row),
  topic_name: row.topicName,
  topic_position: row.topicPosition,
  class_id: effectiveClassId(row),
  class_name: row.className,
  division_id: effectiveDivisionId(row),
  division_name: row.divisionName,
  opens_at: row.opensAt,
  closes_at: row.closesAt,
  competition_id: row.competitionId,
  competition_name: row.competitionName,
  time_zone: row.timeZone,
  votes: row.votes,
  submitted_at: row.submittedAt,
});

const voteColumns = {
  entry_id: sql<string>`coalesce(${votes.submissionId}, ${votes.participantId})`,
  rank: votes.rank,
  note: votes.note,
};

const starColumns = {
  entry_id: sql<string>`coalesce(${ballotStars.submissionId}, ${ballotStars.participantId})`,
  stars: ballotStars.stars,
};

const isOpen = sql`${rounds.opensAt} <= now() and (${rounds.closesAt} is null or ${rounds.closesAt} > now())`;

export class BallotsService extends Context.Service<
  BallotsService,
  {
    readonly list: (
      caller: BallotCaller["Service"],
      query?: { readonly competition_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Ballot>>;
    readonly get: (caller: BallotCaller["Service"], id: string) => Effect.Effect<BallotDetail, BallotNotFound>;
    readonly vote: (
      caller: BallotCaller["Service"],
      id: string,
      entryId: string,
      input: VoteInput,
    ) => Effect.Effect<
      Vote,
      BallotNotFound | VoteInvalid | EntryNotFound | VoteLimitReached | RoundNotOpen | BallotSubmitted
    >;
    readonly unvote: (
      caller: BallotCaller["Service"],
      id: string,
      entryId: string,
    ) => Effect.Effect<void, BallotNotFound | RoundNotOpen | BallotSubmitted>;
    readonly reorder: (
      caller: BallotCaller["Service"],
      id: string,
      entryIds: ReadonlyArray<string>,
    ) => Effect.Effect<VoteList, BallotNotFound | RoundNotOpen | BallotSubmitted | VoteInvalid>;
    readonly setStar: (
      caller: BallotCaller["Service"],
      id: string,
      entryId: string,
      stars: number,
    ) => Effect.Effect<BallotStar, BallotNotFound | RoundNotOpen | BallotSubmitted | EntryNotFound | VoteInvalid>;
    readonly clearStar: (
      caller: BallotCaller["Service"],
      id: string,
      entryId: string,
    ) => Effect.Effect<void, BallotNotFound | RoundNotOpen | BallotSubmitted | VoteInvalid>;
    readonly submit: (
      caller: BallotCaller["Service"],
      id: string,
    ) => Effect.Effect<Ballot, BallotNotFound | RoundNotOpen | BallotSubmitted | BallotIncomplete>;
  }
>()("blikka/ballots/BallotsService") {
  static readonly layer = Layer.effect(
    BallotsService,
    Effect.gen(function* () {
      const database = yield* Db;

      const baseColumns = {
        id: ballots.id,
        jurorId: ballots.jurorId,
        participantId: ballots.participantId,
        roundId: rounds.id,
        target: rounds.target,
        voters: rounds.voters,
        shortlistSize: rounds.shortlistSize,
        ranking: rounds.ranking,
        sourceRoundId: rounds.sourceRoundId,
        roundTopicId: rounds.topicId,
        roundClassId: rounds.classId,
        roundDivisionId: rounds.divisionId,
        ballotTopicId: ballots.topicId,
        ballotClassId: ballots.classId,
        ballotDivisionId: ballots.divisionId,
        topicName: topics.name,
        topicPosition: topics.position,
        className: classes.name,
        divisionName: divisions.name,
        entryIds: rounds.entryIds,
        opensAt: rounds.opensAt,
        closesAt: rounds.closesAt,
        opened: sql<boolean>`coalesce(${rounds.opensAt} <= now(), false)`,
        competitionId: model.competitions.id,
        competitionName: model.competitions.name,
        timeZone: model.competitions.timeZone,
        submittedAt: ballots.submittedAt,
      };

      const columns = {
        ...baseColumns,
        votes: sql<number>`(
          select count(*)::int from ${votes} v
          left join ${submissions} s on s.id = v.submission_id
          left join ${topics} t on t.id = s.topic_id
          left join ${participants} sp on sp.id = s.participant_id
          left join ${participants} pp on pp.id = v.participant_id
          where v.ballot_id = ${ballots.id}
            and (
              (v.submission_id is not null and sp.deleted_at is null and t.deleted_at is null)
              or (v.participant_id is not null and pp.deleted_at is null)
            )
        )`,
      };

      const owned = Effect.fn("BallotsService.owned")(function* (caller: BallotCaller["Service"]) {
        const live = [isNull(ballots.revokedAt), isNull(rounds.deletedAt), isNull(model.competitions.deletedAt)];
        const { jurorToken } = caller;

        if (jurorToken) {
          const tokenHash = yield* hashTokenEffect(jurorToken);

          return and(...live, eq(jurors.tokenHash, tokenHash), isNull(jurors.revokedAt));
        }

        const participantScope = yield* ownedParticipantsFilter(caller);

        if (!participantScope) {
          return sql`false`;
        }

        return and(
          ...live,
          inArray(
            ballots.participantId,
            database.builder.select({ id: participants.id }).from(participants).where(participantScope),
          ),
        );
      });

      const list = Effect.fn("BallotsService.list")(function* (
        caller: BallotCaller["Service"],
        query?: { readonly competition_id?: string } & PageParams,
      ) {
        const filters = [yield* owned(caller)];

        if (query?.competition_id) {
          filters.push(eq(rounds.competitionId, query.competition_id));
        }

        const where = and(...filters);

        const { items, pagination } = yield* database.paginate(query, {
          count: (db) =>
            db
              .select({ count: count() })
              .from(ballots)
              .innerJoin(rounds, eq(rounds.id, ballots.roundId))
              .innerJoin(model.competitions, eq(model.competitions.id, rounds.competitionId))
              .leftJoin(jurors, eq(jurors.id, ballots.jurorId))
              .where(where),
          items: (db, { limit, offset }) =>
            db
              .select(columns)
              .from(ballots)
              .innerJoin(rounds, eq(rounds.id, ballots.roundId))
              .innerJoin(model.competitions, eq(model.competitions.id, rounds.competitionId))
              .leftJoin(jurors, eq(jurors.id, ballots.jurorId))
              .leftJoin(topics, eq(topics.id, sql`coalesce(${ballots.topicId}, ${rounds.topicId})`))
              .leftJoin(classes, eq(classes.id, sql`coalesce(${ballots.classId}, ${rounds.classId})`))
              .leftJoin(divisions, eq(divisions.id, sql`coalesce(${ballots.divisionId}, ${rounds.divisionId})`))
              .where(where)
              .orderBy(rounds.opensAt, topics.position, ballots.id)
              .limit(limit)
              .offset(offset),
        });

        return { items: items.map(toBallot), pagination };
      });

      const find = Effect.fn("BallotsService.find")(function* (caller: BallotCaller["Service"], id: string) {
        const scope = yield* owned(caller);

        return yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(ballots)
              .innerJoin(rounds, eq(rounds.id, ballots.roundId))
              .innerJoin(model.competitions, eq(model.competitions.id, rounds.competitionId))
              .leftJoin(jurors, eq(jurors.id, ballots.jurorId))
              .leftJoin(topics, eq(topics.id, sql`coalesce(${ballots.topicId}, ${rounds.topicId})`))
              .leftJoin(classes, eq(classes.id, sql`coalesce(${ballots.classId}, ${rounds.classId})`))
              .leftJoin(divisions, eq(divisions.id, sql`coalesce(${ballots.divisionId}, ${rounds.divisionId})`))
              .where(and(scope, eq(ballots.id, id))),
          () => new BallotNotFound(),
        );
      });

      const findMeta = Effect.fn("BallotsService.findMeta")(function* (caller: BallotCaller["Service"], id: string) {
        const scope = yield* owned(caller);

        return yield* database.firstRowOrFail(
          (db) =>
            db
              .select(baseColumns)
              .from(ballots)
              .innerJoin(rounds, eq(rounds.id, ballots.roundId))
              .innerJoin(model.competitions, eq(model.competitions.id, rounds.competitionId))
              .leftJoin(jurors, eq(jurors.id, ballots.jurorId))
              .leftJoin(topics, eq(topics.id, sql`coalesce(${ballots.topicId}, ${rounds.topicId})`))
              .leftJoin(classes, eq(classes.id, sql`coalesce(${ballots.classId}, ${rounds.classId})`))
              .leftJoin(divisions, eq(divisions.id, sql`coalesce(${ballots.divisionId}, ${rounds.divisionId})`))
              .where(and(scope, eq(ballots.id, id))),
          () => new BallotNotFound(),
        );
      });

      const scopeOf = (row: {
        readonly competitionId: string;
        readonly target: "photo" | "series";
        readonly roundTopicId: string | null;
        readonly roundClassId: string | null;
        readonly roundDivisionId: string | null;
        readonly ballotTopicId: string | null;
        readonly ballotClassId: string | null;
        readonly ballotDivisionId: string | null;
        readonly entryIds: ReadonlyArray<string> | null;
        readonly participantId: string | null;
      }): EntryScope => ({
        competitionId: row.competitionId,
        target: row.target,
        topicId: effectiveTopicId(row),
        classId: effectiveClassId(row),
        divisionId: effectiveDivisionId(row),
        entryIds: row.entryIds,
        excludeParticipantId: row.participantId,
      });

      const countEligibleEntries = Effect.fn("BallotsService.countEligibleEntries")(function* (scope: EntryScope) {
        if (scope.target === "series") {
          const row = yield* database.firstRow((db) =>
            db
              .select({ n: count() })
              .from(participants)
              .where(and(...seriesEntryFilters(db, scope))),
          );

          return row?.n ?? 0;
        }

        const row = yield* database.firstRow((db) =>
          db
            .select({ n: count() })
            .from(submissions)
            .innerJoin(participants, eq(participants.id, submissions.participantId))
            .innerJoin(topics, eq(topics.id, submissions.topicId))
            .where(and(...photoEntryFilters(scope))),
        );

        return row?.n ?? 0;
      });

      const assertEntryInScope = Effect.fn("BallotsService.assertEntryInScope")(function* (
        scope: EntryScope,
        entryId: string,
      ) {
        if (scope.target === "series") {
          yield* database.firstRowOrFail(
            (db) =>
              db
                .select({ id: participants.id })
                .from(participants)
                .where(and(...seriesEntryFilters(db, scope), eq(participants.id, entryId))),
            () => new EntryNotFound(),
          );
        } else {
          yield* database.firstRowOrFail(
            (db) =>
              db
                .select({ id: submissions.id })
                .from(submissions)
                .innerJoin(participants, eq(participants.id, submissions.participantId))
                .innerJoin(topics, eq(topics.id, submissions.topicId))
                .where(and(...photoEntryFilters(scope), eq(submissions.id, entryId))),
            () => new EntryNotFound(),
          );
        }
      });

      const entriesOf = Effect.fn("BallotsService.entriesOf")(function* (
        row: Omit<Row, "votes">,
      ): Effect.fn.Return<Array<BallotEntry>> {
        if (!row.opened) {
          return [];
        }

        const scope = scopeOf(row);

        if (row.target === "series") {
          const seriesRows = yield* database.query((db) =>
            db
              .select({
                participant_id: participants.id,
              })
              .from(participants)
              .where(and(...seriesEntryFilters(db, scope)))
              .orderBy(...seriesEntryOrder(row.roundId)),
          );

          if (seriesRows.length === 0) {
            return [];
          }

          const participantIds = seriesRows.map((entry) => entry.participant_id);

          const photoRows = yield* database.query((db) =>
            db
              .select({
                participant_id: submissions.participantId,
                submission_id: submissions.id,
                topic_name: topics.name,
                topic_position: topics.position,
              })
              .from(submissions)
              .innerJoin(topics, eq(topics.id, submissions.topicId))
              .where(and(inArray(submissions.participantId, participantIds), isNull(topics.deletedAt)))
              .orderBy(topics.position, submissions.id),
          );

          const byParticipant = new Map<string, Array<BallotPhoto>>();

          for (const photo of photoRows) {
            const listForParticipant = byParticipant.get(photo.participant_id);

            const item: BallotPhoto = {
              submission_id: photo.submission_id,
              topic_name: photo.topic_name,
              topic_position: photo.topic_position,
            };

            if (listForParticipant) {
              listForParticipant.push(item);
            } else {
              byParticipant.set(photo.participant_id, [item]);
            }
          }

          const result: Array<BallotEntry> = [];

          for (const entry of seriesRows) {
            const photos = byParticipant.get(entry.participant_id) ?? [];

            if (photos.length > 0) {
              result.push({ id: entry.participant_id, number: result.length + 1, photos });
            }
          }

          return result;
        }

        const all = yield* database.query((db) =>
          db
            .select({
              submission_id: submissions.id,
              topic_name: topics.name,
              topic_position: topics.position,
            })
            .from(submissions)
            .innerJoin(participants, eq(participants.id, submissions.participantId))
            .innerJoin(topics, eq(topics.id, submissions.topicId))
            .where(and(...photoEntryFilters(scope)))
            .orderBy(...photoEntryOrder(row.roundId)),
        );

        return all.map((entry, index) => ({
          id: entry.submission_id,
          number: index + 1,
          photos: [
            {
              submission_id: entry.submission_id,
              topic_name: entry.topic_name,
              topic_position: entry.topic_position,
            },
          ],
        }));
      });

      const get = Effect.fn("BallotsService.get")(function* (caller: BallotCaller["Service"], id: string) {
        const row = yield* findMeta(caller, id);
        const concurrency = yield* database.concurrency;

        const [ballotEntries, cast, stars] = yield* Effect.all(
          [
            entriesOf(row),
            database.query((db) =>
              db
                .select(voteColumns)
                .from(votes)
                .where(eq(votes.ballotId, id))
                .orderBy(sql`${votes.rank} asc nulls last`, votes.createdAt, votes.id),
            ),
            row.jurorId
              ? database.query((db) =>
                  db
                    .select(starColumns)
                    .from(ballotStars)
                    .where(eq(ballotStars.ballotId, id))
                    .orderBy(sql`coalesce(${ballotStars.submissionId}, ${ballotStars.participantId})`),
                )
              : Effect.succeed<Array<BallotStar>>([]),
          ],
          { concurrency },
        );

        const eligibleIds = new Set(ballotEntries.map((entry) => entry.id));
        const liveVotes = cast.filter((item) => eligibleIds.has(item.entry_id));
        const liveStars = stars.filter((item) => eligibleIds.has(item.entry_id));

        return {
          ballot: toBallot({ ...row, votes: liveVotes.length }),
          entries: ballotEntries,
          votes: liveVotes,
          stars: liveStars,
        };
      });

      const lockOpen = Effect.fn("BallotsService.lockOpen")(function* (id: string) {
        const locked = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: ballots.id,
                jurorId: ballots.jurorId,
                participantId: ballots.participantId,
                submittedAt: ballots.submittedAt,
                roundOpen: sql<boolean>`coalesce(${isOpen}, false)`,
                competitionId: rounds.competitionId,
                target: rounds.target,
                voters: rounds.voters,
                shortlistSize: rounds.shortlistSize,
                ranking: rounds.ranking,
                roundTopicId: rounds.topicId,
                roundClassId: rounds.classId,
                roundDivisionId: rounds.divisionId,
                ballotTopicId: ballots.topicId,
                ballotClassId: ballots.classId,
                ballotDivisionId: ballots.divisionId,
                entryIds: rounds.entryIds,
              })
              .from(ballots)
              .innerJoin(rounds, eq(rounds.id, ballots.roundId))
              .where(and(eq(ballots.id, id), isNull(ballots.revokedAt), isNull(rounds.deletedAt)))
              .for("update", { of: ballots }),
          () => new BallotNotFound(),
        );

        if (!locked.roundOpen) {
          return yield* new RoundNotOpen();
        }

        if (locked.submittedAt) {
          return yield* new BallotSubmitted();
        }

        return locked;
      });

      const assignRanksBulk = (ballotId: string, orderedVoteIds: ReadonlyArray<string>) =>
        Effect.gen(function* () {
          if (orderedVoteIds.length === 0) {
            return;
          }

          yield* database.query((db) => db.update(votes).set({ rank: null }).where(eq(votes.ballotId, ballotId)));

          const idParams = sql.join(
            orderedVoteIds.map((voteId) => sql`${voteId}::uuid`),
            sql`, `,
          );

          yield* database.query((db) =>
            db.execute(
              sql`update ${votes} as v set rank = u.ord::smallint, updated_at = now() from unnest(array[${idParams}]) with ordinality as u(id, ord) where v.id = u.id and v.ballot_id = ${ballotId}`,
            ),
          );
        });

      const compactRanks = (ballotId: string) =>
        Effect.gen(function* () {
          const remaining = yield* database.query((db) =>
            db
              .select({ id: votes.id })
              .from(votes)
              .where(eq(votes.ballotId, ballotId))
              .orderBy(sql`${votes.rank} asc nulls last`, votes.createdAt, votes.id),
          );

          yield* assignRanksBulk(
            ballotId,
            remaining.map((item) => item.id),
          );
        });

      const pruneOrphanedVotes = (ballotId: string, scope: EntryScope, ranking: RoundRanking) =>
        Effect.gen(function* () {
          const deleted = yield* database.query((db) =>
            db
              .delete(votes)
              .where(
                and(
                  eq(votes.ballotId, ballotId),
                  scope.target === "series"
                    ? notExists(
                        db
                          .select({ one: sql`1` })
                          .from(participants)
                          .where(and(...seriesEntryFilters(db, scope), eq(participants.id, votes.participantId))),
                      )
                    : notExists(
                        db
                          .select({ one: sql`1` })
                          .from(submissions)
                          .innerJoin(participants, eq(participants.id, submissions.participantId))
                          .innerJoin(topics, eq(topics.id, submissions.topicId))
                          .where(and(...photoEntryFilters(scope), eq(submissions.id, votes.submissionId))),
                      ),
                ),
              )
              .returning({ rank: votes.rank }),
          );

          if (ranking === "ranked" && deleted.some((item) => item.rank !== null)) {
            yield* compactRanks(ballotId);
          }
        });

      const prepareVoteSlot = (ballotId: string, shortlistSize: number, hasExisting: boolean) =>
        Effect.gen(function* () {
          if (shortlistSize === 1 && !hasExisting) {
            yield* database.query((db) => db.delete(votes).where(eq(votes.ballotId, ballotId)));

            return { count: 0, maxRank: 0 };
          }

          const cast = yield* database.firstRow((db) =>
            db
              .select({
                n: count(),
                maxRank: sql<number>`coalesce(max(${votes.rank}), 0)::int`,
              })
              .from(votes)
              .where(eq(votes.ballotId, ballotId)),
          );

          const n = cast?.n ?? 0;
          const maxRank = cast?.maxRank ?? 0;

          if (!hasExisting && n >= shortlistSize) {
            return yield* new VoteLimitReached();
          }

          return { count: n, maxRank };
        });

      const resolveVoteRank = (
        ballotId: string,
        entryId: string,
        isSeries: boolean,
        ranking: RoundRanking,
        existingRank: number | null | undefined,
        favoriteInput: boolean | undefined,
        maxRank: number,
      ) =>
        Effect.gen(function* () {
          if (ranking === "favorite") {
            const isFavorite = favoriteInput ?? existingRank === 1;

            if (isFavorite) {
              yield* database.query((db) =>
                db
                  .update(votes)
                  .set({ rank: null, updatedAt: sql`now()` })
                  .where(
                    and(
                      eq(votes.ballotId, ballotId),
                      eq(votes.rank, 1),
                      isSeries ? ne(votes.participantId, entryId) : ne(votes.submissionId, entryId),
                    ),
                  ),
              );

              return 1;
            }

            return null;
          }

          if (ranking === "ranked") {
            return existingRank ?? maxRank + 1;
          }

          return null;
        });

      const vote = Effect.fn("BallotsService.vote")(function* (
        caller: BallotCaller["Service"],
        id: string,
        entryId: string,
        input: VoteInput,
      ) {
        const meta = yield* findMeta(caller, id);

        return yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockOpen(meta.id);
            const scope = scopeOf(locked);
            const isSeries = locked.target === "series";

            if (input.favorite && locked.ranking !== "favorite") {
              return yield* new VoteInvalid({ reason: "favorite_not_allowed" });
            }

            yield* assertEntryInScope(scope, entryId);
            yield* pruneOrphanedVotes(id, scope, locked.ranking);

            const entryMatch = isSeries ? eq(votes.participantId, entryId) : eq(votes.submissionId, entryId);

            const existing = yield* database.firstRow((db) =>
              db
                .select(voteColumns)
                .from(votes)
                .where(and(eq(votes.ballotId, id), entryMatch)),
            );

            const { maxRank } = yield* prepareVoteSlot(id, locked.shortlistSize, existing !== undefined);

            const nextRank = yield* resolveVoteRank(
              id,
              entryId,
              isSeries,
              locked.ranking,
              existing ? existing.rank : undefined,
              input.favorite,
              maxRank,
            );

            const note = input.note === undefined ? (existing?.note ?? null) : input.note || null;

            if (existing) {
              return yield* database.returningOne((db) =>
                db
                  .update(votes)
                  .set({ rank: nextRank, note, updatedAt: sql`now()` })
                  .where(and(eq(votes.ballotId, id), entryMatch))
                  .returning(voteColumns),
              );
            }

            return yield* database.returningOne((db) =>
              db
                .insert(votes)
                .values({
                  ballotId: id,
                  submissionId: isSeries ? null : entryId,
                  participantId: isSeries ? entryId : null,
                  rank: nextRank,
                  note,
                })
                .returning(voteColumns),
            );
          }),
        );
      });

      const unvote = Effect.fn("BallotsService.unvote")(function* (
        caller: BallotCaller["Service"],
        id: string,
        entryId: string,
      ) {
        const meta = yield* findMeta(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockOpen(meta.id);

            const entryMatch =
              locked.target === "series" ? eq(votes.participantId, entryId) : eq(votes.submissionId, entryId);

            const deleted = yield* database.query((db) =>
              db
                .delete(votes)
                .where(and(eq(votes.ballotId, id), entryMatch))
                .returning({ rank: votes.rank }),
            );

            if (locked.ranking === "ranked" && deleted.some((item) => item.rank !== null)) {
              yield* compactRanks(id);
            }
          }),
        );
      });

      const reorder = Effect.fn("BallotsService.reorder")(function* (
        caller: BallotCaller["Service"],
        id: string,
        entryIds: ReadonlyArray<string>,
      ) {
        const meta = yield* findMeta(caller, id);

        const items = yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockOpen(meta.id);

            if (locked.ranking !== "ranked") {
              return yield* new VoteInvalid({ reason: "ranking_not_allowed" });
            }

            yield* pruneOrphanedVotes(id, scopeOf(locked), locked.ranking);

            const current = yield* database.query((db) =>
              db
                .select({
                  id: votes.id,
                  entry_id: sql<string>`coalesce(${votes.submissionId}, ${votes.participantId})`,
                })
                .from(votes)
                .where(eq(votes.ballotId, id)),
            );

            const idByEntry = new Map(current.map((item) => [item.entry_id, item.id]));
            const uniqueRequested = new Set(entryIds);

            if (
              uniqueRequested.size !== entryIds.length ||
              entryIds.length !== current.length ||
              entryIds.some((entryId) => !idByEntry.has(entryId))
            ) {
              return yield* new VoteInvalid({ reason: "order_mismatch" });
            }

            yield* assignRanksBulk(
              id,
              entryIds.map((entryId) => idByEntry.get(entryId)!),
            );

            return yield* database.query((db) =>
              db
                .select(voteColumns)
                .from(votes)
                .where(eq(votes.ballotId, id))
                .orderBy(sql`${votes.rank} asc nulls last`, votes.createdAt, votes.id),
            );
          }),
        );

        return { items };
      });

      const setStar = Effect.fn("BallotsService.setStar")(function* (
        caller: BallotCaller["Service"],
        id: string,
        entryId: string,
        stars: number,
      ) {
        const meta = yield* findMeta(caller, id);

        return yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockOpen(meta.id);

            if (!locked.jurorId) {
              return yield* new VoteInvalid({ reason: "stars_not_allowed" });
            }

            const scope = scopeOf(locked);
            const isSeries = locked.target === "series";

            const entryMatch = isSeries
              ? eq(ballotStars.participantId, entryId)
              : eq(ballotStars.submissionId, entryId);

            yield* assertEntryInScope(scope, entryId);

            const existing = yield* database.firstRow((db) =>
              db
                .select({ id: ballotStars.id })
                .from(ballotStars)
                .where(and(eq(ballotStars.ballotId, id), entryMatch)),
            );

            if (existing) {
              return yield* database.returningOne((db) =>
                db
                  .update(ballotStars)
                  .set({ stars, updatedAt: sql`now()` })
                  .where(eq(ballotStars.id, existing.id))
                  .returning(starColumns),
              );
            }

            return yield* database.returningOne((db) =>
              db
                .insert(ballotStars)
                .values({
                  ballotId: id,
                  submissionId: isSeries ? null : entryId,
                  participantId: isSeries ? entryId : null,
                  stars,
                })
                .returning(starColumns),
            );
          }),
        );
      });

      const clearStar = Effect.fn("BallotsService.clearStar")(function* (
        caller: BallotCaller["Service"],
        id: string,
        entryId: string,
      ) {
        const meta = yield* findMeta(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockOpen(meta.id);

            if (!locked.jurorId) {
              return yield* new VoteInvalid({ reason: "stars_not_allowed" });
            }

            const entryMatch =
              locked.target === "series"
                ? eq(ballotStars.participantId, entryId)
                : eq(ballotStars.submissionId, entryId);

            yield* database.query((db) => db.delete(ballotStars).where(and(eq(ballotStars.ballotId, id), entryMatch)));
          }),
        );
      });

      const submit = Effect.fn("BallotsService.submit")(function* (caller: BallotCaller["Service"], id: string) {
        const meta = yield* findMeta(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockOpen(meta.id);
            const scope = scopeOf(locked);

            yield* pruneOrphanedVotes(id, scope, locked.ranking);

            const eligibleCount = yield* countEligibleEntries(scope);
            const required = Math.min(locked.shortlistSize, eligibleCount);

            const stats = yield* database.firstRow((db) =>
              db
                .select({
                  picked: count(),
                  hasTopPick: sql<boolean>`coalesce(bool_or(${votes.rank} = 1), false)`,
                  hasNullRank: sql<boolean>`coalesce(bool_or(${votes.rank} is null), false)`,
                })
                .from(votes)
                .where(eq(votes.ballotId, id)),
            );

            const picked = stats?.picked ?? 0;

            if (picked < required) {
              return yield* new BallotIncomplete({
                reason: "shortlist_incomplete",
                picked,
                required,
              });
            }

            if (locked.ranking === "favorite" && required >= 1 && !stats?.hasTopPick) {
              return yield* new BallotIncomplete({
                reason: "favorite_required",
                picked,
                required,
              });
            }

            if (locked.ranking === "ranked" && picked > 0 && stats?.hasNullRank) {
              yield* compactRanks(id);
            }

            yield* database.query((db) =>
              db
                .update(ballots)
                .set({ submittedAt: sql`now()` })
                .where(and(eq(ballots.id, id), isNull(ballots.revokedAt))),
            );
          }),
        );

        return toBallot(yield* find(caller, id));
      });

      return BallotsService.of({ list, get, vote, unvote, reorder, setStar, clearStar, submit });
    }),
  );
}
