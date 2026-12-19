import { and, count, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { BallotCaller } from "../auth/BallotSession.ts";
import { hashToken } from "../auth/tokens.ts";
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
import type { RoundTarget } from "../rounds/schemas.ts";
import { rulesOf } from "../rounds/service.ts";
import { checkVote } from "./checkVote.ts";
import {
  type Ballot,
  type BallotDetail,
  type BallotEntry,
  BallotNotFound,
  type BallotPhoto,
  BallotSubmitted,
  EntryNotFound,
  RoundNotOpen,
  type Vote,
  type VoteInput,
  VoteInvalid,
  VoteLimitReached,
} from "./schemas.ts";

const { ballots, classes, divisions, jurors, participants, rounds, submissions, topics, votes } = model;

type Row = {
  id: string;
  participantId: string | null;
  roundId: string;
  roundName: string;
  target: RoundTarget;
  method: "pick" | "rating";
  maxVotes: number | null;
  favorite: boolean;
  scale: number | null;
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
  jurorNote: string | null;
  entryIds: Array<string> | null;
  opensAt: Date | null;
  closesAt: Date | null;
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
  round_name: row.roundName,
  target: row.target,
  rules: rulesOf(row),
  topic_id: effectiveTopicId(row),
  topic_name: row.topicName,
  topic_position: row.topicPosition,
  class_id: effectiveClassId(row),
  class_name: row.className,
  division_id: effectiveDivisionId(row),
  division_name: row.divisionName,
  juror_note: row.jurorNote,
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
  value: votes.value,
  favorite: votes.favorite,
  note: votes.note,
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
    readonly submit: (
      caller: BallotCaller["Service"],
      id: string,
    ) => Effect.Effect<Ballot, BallotNotFound | RoundNotOpen | BallotSubmitted>;
  }
>()("blikka/ballots/BallotsService") {
  static readonly layer = Layer.effect(
    BallotsService,
    Effect.gen(function* () {
      const database = yield* Db;

      const baseColumns = {
        id: ballots.id,
        participantId: ballots.participantId,
        roundId: rounds.id,
        roundName: rounds.name,
        target: rounds.target,
        method: rounds.method,
        maxVotes: rounds.maxVotes,
        favorite: rounds.favorite,
        scale: rounds.scale,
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
        jurorNote: jurors.note,
        entryIds: rounds.entryIds,
        opensAt: rounds.opensAt,
        closesAt: rounds.closesAt,
        competitionId: model.competitions.id,
        competitionName: model.competitions.name,
        timeZone: model.competitions.timeZone,
        submittedAt: ballots.submittedAt,
      };

      const columns = {
        ...baseColumns,
        votes: database.builder.$count(votes, eq(votes.ballotId, ballots.id)),
      };

      const owned = Effect.fn("BallotsService.owned")(function* (caller: BallotCaller["Service"]) {
        const live = [isNull(ballots.revokedAt), isNull(rounds.deletedAt), isNull(model.competitions.deletedAt)];
        const { jurorToken } = caller;

        if (jurorToken) {
          const tokenHash = yield* Effect.promise(() => hashToken(jurorToken));

          return and(
            ...live,
            eq(jurors.tokenHash, tokenHash),
            isNull(jurors.revokedAt),
            or(isNull(jurors.expiresAt), gt(jurors.expiresAt, sql`now()`)),
          );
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

      const scopeOf = (row: Omit<Row, "votes">): EntryScope => ({
        roundId: row.roundId,
        competitionId: row.competitionId,
        target: row.target,
        topicId: effectiveTopicId(row),
        classId: effectiveClassId(row),
        divisionId: effectiveDivisionId(row),
        entryIds: row.entryIds,
        excludeParticipantId: row.participantId,
      });

      const entriesOf = Effect.fn("BallotsService.entriesOf")(function* (
        row: Omit<Row, "votes">,
      ): Effect.fn.Return<Array<BallotEntry>> {
        if (!row.opensAt || row.opensAt.getTime() > Date.now()) {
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

        const [ballotEntries, cast] = yield* Effect.all(
          [
            entriesOf(row),
            database.query((db) =>
              db
                .select(voteColumns)
                .from(votes)
                .where(eq(votes.ballotId, id))
                .orderBy(sql`coalesce(${votes.submissionId}, ${votes.participantId})`),
            ),
          ],
          { concurrency },
        );

        return { ballot: toBallot({ ...row, votes: cast.length }), entries: ballotEntries, votes: cast };
      });

      const lockOpen = Effect.fn("BallotsService.lockOpen")(function* (id: string) {
        const locked = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                submittedAt: ballots.submittedAt,
                roundOpen: sql<boolean>`coalesce(${isOpen}, false)`,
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
      });

      const vote = Effect.fn("BallotsService.vote")(function* (
        caller: BallotCaller["Service"],
        id: string,
        entryId: string,
        input: VoteInput,
      ) {
        const row = yield* findMeta(caller, id);
        const rules = rulesOf(row);
        const scope = scopeOf(row);
        const isSeries = row.target === "series";

        return yield* database.transaction(
          Effect.gen(function* () {
            yield* lockOpen(row.id);

            if (isSeries) {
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

            const entryMatch = isSeries ? eq(votes.participantId, entryId) : eq(votes.submissionId, entryId);

            const existing = yield* database.firstRow((db) =>
              db
                .select(voteColumns)
                .from(votes)
                .where(and(eq(votes.ballotId, id), entryMatch)),
            );

            const checked = checkVote(rules, input, existing?.value);

            if (!checked.ok) {
              return yield* new VoteInvalid({ reason: checked.reason });
            }

            if (!existing && rules.method === "pick") {
              if (rules.max_votes === 1) {
                yield* database.query((db) => db.delete(votes).where(eq(votes.ballotId, id)));
              } else {
                const cast = yield* database.firstRow((db) =>
                  db.select({ n: count() }).from(votes).where(eq(votes.ballotId, id)),
                );

                if ((cast?.n ?? 0) >= rules.max_votes) {
                  return yield* new VoteLimitReached();
                }
              }
            }

            const favorite = checked.favorite ?? existing?.favorite ?? false;
            const note = input.note === undefined ? (existing?.note ?? null) : input.note || null;

            if (favorite) {
              yield* database.query((db) =>
                db
                  .update(votes)
                  .set({ favorite: false })
                  .where(
                    and(
                      eq(votes.ballotId, id),
                      eq(votes.favorite, true),
                      isSeries ? ne(votes.participantId, entryId) : ne(votes.submissionId, entryId),
                    ),
                  ),
              );
            }

            if (existing) {
              return yield* database.returningOne((db) =>
                db
                  .update(votes)
                  .set({ value: checked.value, favorite, note, updatedAt: sql`now()` })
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
                  value: checked.value,
                  favorite,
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
        const row = yield* findMeta(caller, id);
        const entryMatch = row.target === "series" ? eq(votes.participantId, entryId) : eq(votes.submissionId, entryId);

        yield* database.transaction(
          Effect.gen(function* () {
            yield* lockOpen(row.id);
            yield* database.query((db) => db.delete(votes).where(and(eq(votes.ballotId, id), entryMatch)));
          }),
        );
      });

      const submit = Effect.fn("BallotsService.submit")(function* (caller: BallotCaller["Service"], id: string) {
        const row = yield* findMeta(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            yield* lockOpen(row.id);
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

      return BallotsService.of({ list, get, vote, unvote, submit });
    }),
  );
}
