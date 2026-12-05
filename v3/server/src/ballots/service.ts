import { and, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { BallotCaller } from "../auth/BallotSession.ts";
import { hashToken } from "../auth/tokens.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { ownedParticipantsFilter } from "../participants/ParticipantRepo.ts";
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

const {
  judgingRounds: rounds,
  judgingEntries: entries,
  judgingVoters: voters,
  judgingVotes: votes,
  participants,
  submissions,
} = model;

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
  opensAt: Date | null;
  closesAt: Date | null;
  competitionId: string;
  competitionName: string;
  timeZone: string;
  votes: number;
  submittedAt: Date | null;
};

const toBallot = (row: Row): Ballot => ({
  id: row.id,
  round_id: row.roundId,
  round_name: row.roundName,
  target: row.target,
  rules: rulesOf(row),
  opens_at: row.opensAt,
  closes_at: row.closesAt,
  competition_id: row.competitionId,
  competition_name: row.competitionName,
  time_zone: row.timeZone,
  votes: row.votes,
  submitted_at: row.submittedAt,
});

const voteColumns = {
  entry_id: votes.entryId,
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
        id: voters.id,
        participantId: voters.participantId,
        roundId: rounds.id,
        roundName: rounds.name,
        target: rounds.target,
        method: rounds.method,
        maxVotes: rounds.maxVotes,
        favorite: rounds.favorite,
        scale: rounds.scale,
        opensAt: rounds.opensAt,
        closesAt: rounds.closesAt,
        competitionId: model.competitions.id,
        competitionName: model.competitions.name,
        timeZone: model.competitions.timeZone,
        submittedAt: voters.submittedAt,
      };

      const columns = {
        ...baseColumns,
        votes: database.builder.$count(votes, eq(votes.voterId, voters.id)),
      };

      const owned = Effect.fn("BallotsService.owned")(function* (caller: BallotCaller["Service"]) {
        const live = [isNull(voters.revokedAt), isNull(rounds.deletedAt), isNull(model.competitions.deletedAt)];
        const { jurorToken } = caller;

        if (jurorToken) {
          const tokenHash = yield* Effect.promise(() => hashToken(jurorToken));

          return and(...live, eq(voters.tokenHash, tokenHash));
        }

        const participantScope = yield* ownedParticipantsFilter(caller);

        if (!participantScope) {
          return sql`false`;
        }

        return and(
          ...live,
          inArray(
            voters.participantId,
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
              .from(voters)
              .innerJoin(rounds, eq(rounds.id, voters.roundId))
              .innerJoin(model.competitions, eq(model.competitions.id, rounds.competitionId))
              .where(where),
          items: (db, { limit, offset }) =>
            db
              .select(columns)
              .from(voters)
              .innerJoin(rounds, eq(rounds.id, voters.roundId))
              .innerJoin(model.competitions, eq(model.competitions.id, rounds.competitionId))
              .where(where)
              .orderBy(rounds.opensAt, voters.id)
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
              .from(voters)
              .innerJoin(rounds, eq(rounds.id, voters.roundId))
              .innerJoin(model.competitions, eq(model.competitions.id, rounds.competitionId))
              .where(and(scope, eq(voters.id, id))),
          () => new BallotNotFound(),
        );
      });

      const findMeta = Effect.fn("BallotsService.findMeta")(function* (caller: BallotCaller["Service"], id: string) {
        const scope = yield* owned(caller);

        return yield* database.firstRowOrFail(
          (db) =>
            db
              .select(baseColumns)
              .from(voters)
              .innerJoin(rounds, eq(rounds.id, voters.roundId))
              .innerJoin(model.competitions, eq(model.competitions.id, rounds.competitionId))
              .where(and(scope, eq(voters.id, id))),
          () => new BallotNotFound(),
        );
      });

      const entriesOf = Effect.fn("BallotsService.entriesOf")(function* (
        row: Pick<Row, "roundId" | "participantId" | "target">,
      ): Effect.fn.Return<Array<BallotEntry>> {
        if (row.target === "series") {
          const seriesRows = yield* database.query((db) =>
            db
              .select({
                id: entries.id,
                number: entries.number,
                participant_id: participants.id,
              })
              .from(entries)
              .innerJoin(participants, eq(participants.id, entries.participantId))
              .where(and(eq(entries.roundId, row.roundId), isNull(participants.deletedAt)))
              .orderBy(entries.number),
          );

          const visible = seriesRows.filter((entry) => entry.participant_id !== row.participantId);

          if (visible.length === 0) {
            return [];
          }

          const participantIds = visible.map((entry) => entry.participant_id);

          const photoRows = yield* database.query((db) =>
            db
              .select({
                participant_id: submissions.participantId,
                submission_id: submissions.id,
                topic_name: model.topics.name,
                topic_position: model.topics.position,
              })
              .from(submissions)
              .innerJoin(model.topics, eq(model.topics.id, submissions.topicId))
              .where(and(inArray(submissions.participantId, participantIds), isNull(model.topics.deletedAt)))
              .orderBy(model.topics.position, submissions.id),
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

          return visible.flatMap((entry) => {
            const photos = byParticipant.get(entry.participant_id) ?? [];

            return photos.length > 0 ? [{ id: entry.id, number: entry.number, photos }] : [];
          });
        }

        const all = yield* database.query((db) =>
          db
            .select({
              id: entries.id,
              submission_id: submissions.id,
              number: entries.number,
              participant_id: submissions.participantId,
              topic_name: model.topics.name,
              topic_position: model.topics.position,
            })
            .from(entries)
            .innerJoin(submissions, eq(submissions.id, entries.submissionId))
            .innerJoin(participants, eq(participants.id, submissions.participantId))
            .innerJoin(model.topics, eq(model.topics.id, submissions.topicId))
            .where(and(eq(entries.roundId, row.roundId), isNull(participants.deletedAt)))
            .orderBy(entries.number),
        );

        return all.flatMap((entry) =>
          entry.participant_id === row.participantId
            ? []
            : [
                {
                  id: entry.id,
                  number: entry.number,
                  photos: [
                    {
                      submission_id: entry.submission_id,
                      topic_name: entry.topic_name,
                      topic_position: entry.topic_position,
                    },
                  ],
                },
              ],
        );
      });

      const get = Effect.fn("BallotsService.get")(function* (caller: BallotCaller["Service"], id: string) {
        const row = yield* findMeta(caller, id);
        const concurrency = yield* database.concurrency;

        const [ballotEntries, cast] = yield* Effect.all(
          [
            entriesOf(row),
            database.query((db) =>
              db.select(voteColumns).from(votes).where(eq(votes.voterId, id)).orderBy(votes.entryId),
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
                submittedAt: voters.submittedAt,
                roundOpen: sql<boolean>`coalesce(${isOpen}, false)`,
              })
              .from(voters)
              .innerJoin(rounds, eq(rounds.id, voters.roundId))
              .where(and(eq(voters.id, id), isNull(voters.revokedAt), isNull(rounds.deletedAt)))
              .for("update", { of: voters }),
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

        return yield* database.transaction(
          Effect.gen(function* () {
            yield* lockOpen(row.id);

            const eligible = [
              eq(entries.roundId, row.roundId),
              eq(entries.id, entryId),
              isNull(participants.deletedAt),
            ];

            if (row.participantId) {
              eligible.push(ne(participants.id, row.participantId));
            }

            yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({ entryId: entries.id })
                  .from(entries)
                  .leftJoin(submissions, eq(submissions.id, entries.submissionId))
                  .innerJoin(
                    participants,
                    eq(participants.id, sql`coalesce(${entries.participantId}, ${submissions.participantId})`),
                  )
                  .where(and(...eligible)),
              () => new EntryNotFound(),
            );

            const existing = yield* database.firstRow((db) =>
              db
                .select(voteColumns)
                .from(votes)
                .where(and(eq(votes.voterId, id), eq(votes.entryId, entryId))),
            );

            const checked = checkVote(rules, input, existing?.value);

            if (!checked.ok) {
              return yield* new VoteInvalid({ reason: checked.reason });
            }

            if (!existing && rules.method === "pick") {
              if (rules.max_votes === 1) {
                yield* database.query((db) => db.delete(votes).where(eq(votes.voterId, id)));
              } else {
                const cast = yield* database.firstRow((db) =>
                  db.select({ n: count() }).from(votes).where(eq(votes.voterId, id)),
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
                  .where(and(eq(votes.voterId, id), eq(votes.favorite, true), ne(votes.entryId, entryId))),
              );
            }

            return yield* database.returningOne((db) =>
              db
                .insert(votes)
                .values({ roundId: row.roundId, voterId: id, entryId, value: checked.value, favorite, note })
                .onConflictDoUpdate({
                  target: [votes.voterId, votes.entryId],
                  set: { value: checked.value, favorite, note },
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

        yield* database.transaction(
          Effect.gen(function* () {
            yield* lockOpen(row.id);
            yield* database.query((db) =>
              db.delete(votes).where(and(eq(votes.voterId, id), eq(votes.entryId, entryId))),
            );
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
                .update(voters)
                .set({ submittedAt: sql`now()` })
                .where(and(eq(voters.id, id), isNull(voters.revokedAt))),
            );
          }),
        );

        return toBallot(yield* find(caller, id));
      });

      return BallotsService.of({ list, get, vote, unvote, submit });
    }),
  );
}
