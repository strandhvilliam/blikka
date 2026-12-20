import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { BallotCaller } from "../auth/BallotSession.ts";
import { hashTokenEffect } from "../auth/tokens.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { paginateSlice } from "../kit/pagination.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { MediaService } from "../media/service.ts";
import { ownedParticipantsFilter } from "../participants/ParticipantRepo.ts";
import { applyVoteRanks, compactBallotRanks } from "../rounds/entries.ts";
import type { RoundRanking, RoundScope, RoundStatus, RoundTarget, VoterKind } from "../rounds/schemas.ts";
import {
  type Ballot,
  type BallotDetail,
  type BallotEntry,
  BallotIncomplete,
  BallotIneligible,
  type BallotIneligibleReason,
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

const {
  ballots,
  ballotStars,
  classes,
  competitions,
  divisions,
  jurors,
  participants,
  photos,
  roundEntries,
  roundJurors,
  rounds,
  submissions,
  topics,
  votes,
} = model;

type ResolvedRoundAccess = {
  readonly roundId: string;
  readonly name: string;
  readonly status: RoundStatus;
  readonly target: RoundTarget;
  readonly scope: RoundScope;
  readonly voters: VoterKind;
  readonly shortlistSize: number;
  readonly ranking: RoundRanking;
  readonly topicId: string | null;
  readonly topicName: string | null;
  readonly topicPosition: number | null;
  readonly classId: string | null;
  readonly className: string | null;
  readonly divisionId: string | null;
  readonly divisionName: string | null;
  readonly openedAt: Date | null;
  readonly closesAt: Date | null;
  readonly closedAt: Date | null;
  readonly competitionId: string;
  readonly competitionName: string;
  readonly timeZone: string;
  readonly jurorId: string | null;
  readonly participantId: string | null;
  readonly ballotId: string | null;
  readonly submittedAt: Date | null;
  readonly votesCount: number;
};

const isRoundOpen = (row: Pick<ResolvedRoundAccess, "status" | "closesAt">, now = new Date()): boolean =>
  row.status === "open" && (row.closesAt === null || row.closesAt.getTime() > now.getTime());

const toBallot = (row: ResolvedRoundAccess, ineligibleReason: BallotIneligibleReason | null): Ballot => ({
  id: row.roundId,
  round_id: row.roundId,
  name: row.name,
  status: row.status,
  target: row.target,
  scope: row.scope,
  voters: row.voters,
  shortlist_size: row.shortlistSize,
  ranking: row.ranking,
  topic_id: row.topicId,
  topic_name: row.topicName,
  topic_position: row.topicPosition,
  class_id: row.classId,
  class_name: row.className,
  division_id: row.divisionId,
  division_name: row.divisionName,
  opened_at: row.openedAt,
  closes_at: row.closesAt,
  closed_at: row.closedAt,
  competition_id: row.competitionId,
  competition_name: row.competitionName,
  time_zone: row.timeZone,
  votes: row.votesCount,
  submitted_at: row.submittedAt,
  ineligible_reason: ineligibleReason,
});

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
      | BallotNotFound
      | VoteInvalid
      | EntryNotFound
      | VoteLimitReached
      | RoundNotOpen
      | BallotSubmitted
      | BallotIneligible
    >;
    readonly unvote: (
      caller: BallotCaller["Service"],
      id: string,
      entryId: string,
    ) => Effect.Effect<void, BallotNotFound | RoundNotOpen | BallotSubmitted | BallotIneligible>;
    readonly reorder: (
      caller: BallotCaller["Service"],
      id: string,
      entryIds: ReadonlyArray<string>,
    ) => Effect.Effect<VoteList, BallotNotFound | RoundNotOpen | BallotSubmitted | BallotIneligible | VoteInvalid>;
    readonly setStar: (
      caller: BallotCaller["Service"],
      id: string,
      entryId: string,
      stars: number,
    ) => Effect.Effect<
      BallotStar,
      BallotNotFound | RoundNotOpen | BallotSubmitted | BallotIneligible | EntryNotFound | VoteInvalid
    >;
    readonly clearStar: (
      caller: BallotCaller["Service"],
      id: string,
      entryId: string,
    ) => Effect.Effect<void, BallotNotFound | RoundNotOpen | BallotSubmitted | BallotIneligible | VoteInvalid>;
    readonly submit: (
      caller: BallotCaller["Service"],
      id: string,
    ) => Effect.Effect<Ballot, BallotNotFound | RoundNotOpen | BallotSubmitted | BallotIneligible | BallotIncomplete>;
  }
>()("blikka/ballots/BallotsService") {
  static readonly layer = Layer.effect(
    BallotsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const media = yield* MediaService;

      const signPhotoUrls = Effect.fn("BallotsService.signPhotoUrls")(function* (objectKey: string | null) {
        if (objectKey === null) {
          return { thumb_url: null, view_url: null };
        }

        const [thumbUrl, viewUrl] = yield* Effect.all(
          [media.signUrl("thumb", objectKey), media.signUrl("view", objectKey)],
          { concurrency: 2 },
        );

        return { thumb_url: thumbUrl, view_url: viewUrl };
      });

      const resolveJuror = Effect.fn("BallotsService.resolveJuror")(function* (jurorToken: string) {
        const tokenHash = yield* hashTokenEffect(jurorToken);

        return yield* database.firstRow((db) =>
          db
            .select({
              id: jurors.id,
              competitionId: jurors.competitionId,
              shouldTouchLastSeen: sql<boolean>`${jurors.lastSeenAt} is null or ${jurors.lastSeenAt} < now() - interval '1 minute'`,
            })
            .from(jurors)
            .where(and(eq(jurors.tokenHash, tokenHash), isNull(jurors.revokedAt))),
        );
      });

      const touchJurorLastSeen = Effect.fn("BallotsService.touchJurorLastSeen")(function* (juror: {
        readonly id: string;
        readonly shouldTouchLastSeen: boolean;
      }) {
        if (!juror.shouldTouchLastSeen) {
          return;
        }

        yield* database.query((db) =>
          db
            .update(jurors)
            .set({ lastSeenAt: sql`now()` })
            .where(
              and(
                eq(jurors.id, juror.id),
                sql`(${jurors.lastSeenAt} is null or ${jurors.lastSeenAt} < now() - interval '1 minute')`,
              ),
            ),
        );
      });

      const resolveParticipantRows = Effect.fn("BallotsService.resolveParticipantRows")(function* (
        caller: BallotCaller["Service"],
        competitionId?: string,
      ) {
        const scope = yield* ownedParticipantsFilter({ user: caller.user, guestTokens: caller.guestTokens });

        if (!scope) {
          const empty: Array<{ id: string; competitionId: string }> = [];

          return empty;
        }

        const filters = [scope, isNotNull(participants.registeredAt), isNull(participants.deletedAt)];

        if (competitionId) {
          filters.push(eq(participants.competitionId, competitionId));
        }

        return yield* database.query((db) =>
          db
            .select({ id: participants.id, competitionId: participants.competitionId })
            .from(participants)
            .where(and(...filters)),
        );
      });

      const roundSelectFields = {
        roundId: rounds.id,
        name: rounds.name,
        status: rounds.status,
        target: rounds.target,
        scope: rounds.scope,
        voters: rounds.voters,
        shortlistSize: rounds.shortlistSize,
        ranking: rounds.ranking,
        topicId: rounds.topicId,
        topicName: topics.name,
        topicPosition: topics.position,
        classId: rounds.classId,
        className: classes.name,
        divisionId: rounds.divisionId,
        divisionName: divisions.name,
        openedAt: rounds.openedAt,
        closesAt: rounds.closesAt,
        closedAt: rounds.closedAt,
        competitionId: competitions.id,
        competitionName: competitions.name,
        timeZone: competitions.timeZone,
      };

      const votesCountExpr = sql<number>`coalesce((
        select count(*)::int from ${votes} v
        inner join ${roundEntries} re on re.id = v.entry_id
        inner join ${participants} p on p.id = re.participant_id and p.deleted_at is null
        left join ${submissions} s on s.id = re.submission_id
        left join ${topics} t on t.id = s.topic_id
        where v.ballot_id = ${ballots.id}
          and (re.submission_id is null or t.deleted_at is null)
      ), 0)`;

      const computeIneligibleMap = Effect.fn("BallotsService.computeIneligibleMap")(function* (
        rows: ReadonlyArray<ResolvedRoundAccess>,
      ) {
        const result = new Map<string, BallotIneligibleReason | null>();
        const participantRounds = rows.filter((row) => row.participantId !== null && row.status !== "draft");

        if (participantRounds.length === 0) {
          return result;
        }

        const roundsByParticipant = new Map<string, Array<string>>();

        for (const row of participantRounds) {
          const list = roundsByParticipant.get(row.participantId!) ?? [];
          list.push(row.roundId);
          roundsByParticipant.set(row.participantId!, list);
        }

        const concurrency = yield* database.concurrency;

        const statGroups = yield* Effect.forEach(
          [...roundsByParticipant.entries()],
          ([participantId, roundIds]) =>
            database.query((db) =>
              db
                .select({
                  roundId: roundEntries.roundId,
                  hasOwn: sql<boolean>`coalesce(bool_or(${roundEntries.participantId} = ${participantId}), false)`,
                  othersCount: sql<number>`count(*) filter (where ${roundEntries.participantId} <> ${participantId})::int`,
                })
                .from(roundEntries)
                .innerJoin(
                  participants,
                  and(eq(participants.id, roundEntries.participantId), isNull(participants.deletedAt)),
                )
                .leftJoin(submissions, eq(submissions.id, roundEntries.submissionId))
                .leftJoin(topics, eq(topics.id, submissions.topicId))
                .where(
                  and(
                    inArray(roundEntries.roundId, [...new Set(roundIds)]),
                    sql`(${roundEntries.submissionId} is null or ${topics.deletedAt} is null)`,
                  ),
                )
                .groupBy(roundEntries.roundId),
            ),
          { concurrency },
        );

        const statsByRound = new Map<string, { readonly hasOwn: boolean; readonly othersCount: number }>();

        for (const group of statGroups) {
          for (const stat of group) {
            statsByRound.set(stat.roundId, stat);
          }
        }

        for (const row of participantRounds) {
          const stat = statsByRound.get(row.roundId);
          result.set(row.roundId, stat && stat.hasOwn && stat.othersCount < 2 ? "finalist" : null);
        }

        return result;
      });

      const listAccessible = Effect.fn("BallotsService.listAccessible")(function* (
        caller: BallotCaller["Service"],
        competitionId?: string,
      ): Effect.fn.Return<Array<ResolvedRoundAccess>> {
        if (caller.jurorToken) {
          const juror = yield* resolveJuror(caller.jurorToken);

          if (!juror || (competitionId && juror.competitionId !== competitionId)) {
            return [];
          }

          yield* touchJurorLastSeen(juror);

          const rows = yield* database.query((db) =>
            db
              .select({
                ...roundSelectFields,
                ballotId: ballots.id,
                submittedAt: ballots.submittedAt,
                votesCount: votesCountExpr,
              })
              .from(roundJurors)
              .innerJoin(rounds, and(eq(rounds.id, roundJurors.roundId), isNull(rounds.deletedAt)))
              .innerJoin(competitions, and(eq(competitions.id, rounds.competitionId), isNull(competitions.deletedAt)))
              .leftJoin(topics, eq(topics.id, rounds.topicId))
              .leftJoin(classes, eq(classes.id, rounds.classId))
              .leftJoin(divisions, eq(divisions.id, rounds.divisionId))
              .leftJoin(ballots, and(eq(ballots.roundId, rounds.id), eq(ballots.jurorId, juror.id)))
              .where(eq(roundJurors.jurorId, juror.id))
              .orderBy(asc(rounds.position), asc(rounds.createdAt), asc(rounds.id)),
          );

          return rows.map((row) => ({
            ...row,
            jurorId: juror.id,
            participantId: null,
          }));
        }

        const participantRows = yield* resolveParticipantRows(caller, competitionId);

        if (participantRows.length === 0) {
          return [];
        }

        const participantByComp = new Map(participantRows.map((row) => [row.competitionId, row.id]));
        const compIds = [...participantByComp.keys()];

        const rows = yield* database.query((db) =>
          db
            .select({
              ...roundSelectFields,
              ballotId: ballots.id,
              submittedAt: ballots.submittedAt,
              votesCount: votesCountExpr,
              matchedParticipantId: participants.id,
            })
            .from(rounds)
            .innerJoin(competitions, and(eq(competitions.id, rounds.competitionId), isNull(competitions.deletedAt)))
            .innerJoin(
              participants,
              and(
                eq(participants.competitionId, rounds.competitionId),
                inArray(
                  participants.id,
                  participantRows.map((p) => p.id),
                ),
              ),
            )
            .leftJoin(topics, eq(topics.id, rounds.topicId))
            .leftJoin(classes, eq(classes.id, rounds.classId))
            .leftJoin(divisions, eq(divisions.id, rounds.divisionId))
            .leftJoin(ballots, and(eq(ballots.roundId, rounds.id), eq(ballots.participantId, participants.id)))
            .where(
              and(
                inArray(rounds.competitionId, compIds),
                eq(rounds.voters, "participants"),
                isNull(rounds.deletedAt),
                sql`(${rounds.status} = 'open' or (${rounds.status} = 'closed' and ${ballots.submittedAt} is not null))`,
              ),
            )
            .orderBy(asc(rounds.position), asc(rounds.createdAt), asc(rounds.id)),
        );

        return rows.map((row) => ({
          ...row,
          jurorId: null,
          participantId: row.matchedParticipantId,
        }));
      });

      const resolveOne = Effect.fn("BallotsService.resolveOne")(function* (
        caller: BallotCaller["Service"],
        roundId: string,
      ) {
        if (caller.jurorToken) {
          const juror = yield* resolveJuror(caller.jurorToken);

          if (!juror) {
            return yield* new BallotNotFound();
          }

          yield* touchJurorLastSeen(juror);

          const row = yield* database.firstRowOrFail(
            (db) =>
              db
                .select({
                  ...roundSelectFields,
                  ballotId: ballots.id,
                  submittedAt: ballots.submittedAt,
                })
                .from(roundJurors)
                .innerJoin(rounds, and(eq(rounds.id, roundJurors.roundId), isNull(rounds.deletedAt)))
                .innerJoin(competitions, and(eq(competitions.id, rounds.competitionId), isNull(competitions.deletedAt)))
                .leftJoin(topics, eq(topics.id, rounds.topicId))
                .leftJoin(classes, eq(classes.id, rounds.classId))
                .leftJoin(divisions, eq(divisions.id, rounds.divisionId))
                .leftJoin(ballots, and(eq(ballots.roundId, rounds.id), eq(ballots.jurorId, juror.id)))
                .where(and(eq(roundJurors.roundId, roundId), eq(roundJurors.jurorId, juror.id))),
            () => new BallotNotFound(),
          );

          const ineligibleReason: BallotIneligibleReason | null = null;

          return {
            access: { ...row, votesCount: 0, jurorId: juror.id, participantId: null } satisfies ResolvedRoundAccess,
            ineligibleReason,
          };
        }

        const participantRows = yield* resolveParticipantRows(caller);

        if (participantRows.length === 0) {
          return yield* new BallotNotFound();
        }

        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                ...roundSelectFields,
                ballotId: ballots.id,
                submittedAt: ballots.submittedAt,
                matchedParticipantId: participants.id,
              })
              .from(rounds)
              .innerJoin(competitions, and(eq(competitions.id, rounds.competitionId), isNull(competitions.deletedAt)))
              .innerJoin(
                participants,
                and(
                  eq(participants.competitionId, rounds.competitionId),
                  inArray(
                    participants.id,
                    participantRows.map((p) => p.id),
                  ),
                ),
              )
              .leftJoin(topics, eq(topics.id, rounds.topicId))
              .leftJoin(classes, eq(classes.id, rounds.classId))
              .leftJoin(divisions, eq(divisions.id, rounds.divisionId))
              .leftJoin(ballots, and(eq(ballots.roundId, rounds.id), eq(ballots.participantId, participants.id)))
              .where(
                and(
                  eq(rounds.id, roundId),
                  eq(rounds.voters, "participants"),
                  isNull(rounds.deletedAt),
                  ne(rounds.status, "draft"),
                ),
              ),
          () => new BallotNotFound(),
        );

        const access: ResolvedRoundAccess = {
          ...row,
          votesCount: 0,
          jurorId: null,
          participantId: row.matchedParticipantId,
        };

        const ineligibleMap = yield* computeIneligibleMap([access]);

        return {
          access,
          ineligibleReason: ineligibleMap.get(access.roundId) ?? null,
        };
      });

      const ensureBallotId = Effect.fn("BallotsService.ensureBallotId")(function* (access: ResolvedRoundAccess) {
        if (access.ballotId) {
          return access.ballotId;
        }

        if (access.jurorId) {
          yield* database.query((db) =>
            db.insert(ballots).values({ roundId: access.roundId, jurorId: access.jurorId }).onConflictDoNothing(),
          );

          const row = yield* database.firstRowOrFail(
            (db) =>
              db
                .select({ id: ballots.id })
                .from(ballots)
                .where(and(eq(ballots.roundId, access.roundId), eq(ballots.jurorId, access.jurorId!))),
            () => new BallotNotFound(),
          );

          return row.id;
        }

        yield* database.query((db) =>
          db
            .insert(ballots)
            .values({ roundId: access.roundId, participantId: access.participantId })
            .onConflictDoNothing(),
        );

        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: ballots.id })
              .from(ballots)
              .where(and(eq(ballots.roundId, access.roundId), eq(ballots.participantId, access.participantId!))),
          () => new BallotNotFound(),
        );

        return row.id;
      });

      const loadEntriesForAccess = Effect.fn("BallotsService.loadEntriesForAccess")(function* (
        access: ResolvedRoundAccess,
      ) {
        const filters = [
          eq(roundEntries.roundId, access.roundId),
          sql`(${roundEntries.submissionId} is null or ${topics.deletedAt} is null)`,
        ];

        if (access.participantId) {
          filters.push(ne(roundEntries.participantId, access.participantId));
        }

        const entryRows = yield* database.query((db) =>
          db
            .select({
              id: roundEntries.id,
              number: roundEntries.entryNumber,
              participantId: roundEntries.participantId,
              submissionId: roundEntries.submissionId,
              topicName: topics.name,
              topicPosition: topics.position,
              objectKey: photos.objectKey,
            })
            .from(roundEntries)
            .innerJoin(
              participants,
              and(eq(participants.id, roundEntries.participantId), isNull(participants.deletedAt)),
            )
            .leftJoin(submissions, eq(submissions.id, roundEntries.submissionId))
            .leftJoin(topics, eq(topics.id, submissions.topicId))
            .leftJoin(photos, eq(photos.id, submissions.photoId))
            .where(and(...filters))
            .orderBy(asc(roundEntries.position), asc(roundEntries.entryNumber)),
        );

        if (access.target === "photo") {
          const validRows = entryRows.filter(
            (row) => row.submissionId !== null && row.topicName !== null && row.topicPosition !== null,
          );

          return yield* Effect.forEach(
            validRows,
            (row) =>
              Effect.gen(function* () {
                const urls = yield* signPhotoUrls(row.objectKey);

                return {
                  id: row.id,
                  number: row.number,
                  photos: [
                    {
                      submission_id: row.submissionId!,
                      topic_name: row.topicName!,
                      topic_position: row.topicPosition!,
                      ...urls,
                    },
                  ],
                } satisfies BallotEntry;
              }),
            { concurrency: 16 },
          );
        }

        const participantIds = [...new Set(entryRows.map((row) => row.participantId))];

        if (participantIds.length === 0) {
          const empty: Array<BallotEntry> = [];

          return empty;
        }

        const photoRows = yield* database.query((db) =>
          db
            .select({
              participantId: submissions.participantId,
              submissionId: submissions.id,
              topicName: topics.name,
              topicPosition: topics.position,
              objectKey: photos.objectKey,
            })
            .from(submissions)
            .innerJoin(topics, and(eq(topics.id, submissions.topicId), isNull(topics.deletedAt)))
            .leftJoin(photos, eq(photos.id, submissions.photoId))
            .where(inArray(submissions.participantId, participantIds))
            .orderBy(asc(topics.position), asc(submissions.createdAt)),
        );

        const signedPhotos = yield* Effect.forEach(
          photoRows,
          (row) =>
            Effect.gen(function* () {
              const urls = yield* signPhotoUrls(row.objectKey);

              return {
                participantId: row.participantId,
                photo: {
                  submission_id: row.submissionId,
                  topic_name: row.topicName,
                  topic_position: row.topicPosition,
                  ...urls,
                } satisfies BallotPhoto,
              };
            }),
          { concurrency: 16 },
        );

        const photosByParticipant = new Map<string, Array<BallotPhoto>>();

        for (const item of signedPhotos) {
          const list = photosByParticipant.get(item.participantId) ?? [];
          list.push(item.photo);
          photosByParticipant.set(item.participantId, list);
        }

        return entryRows.map((row): BallotEntry => ({
          id: row.id,
          number: row.number,
          photos: photosByParticipant.get(row.participantId) ?? [],
        }));
      });

      const list = Effect.fn("BallotsService.list")(function* (
        caller: BallotCaller["Service"],
        query?: { readonly competition_id?: string } & PageParams,
      ) {
        const rows = yield* listAccessible(caller, query?.competition_id);
        const ineligibleMap = yield* computeIneligibleMap(rows);
        const items = rows.map((row) => toBallot(row, ineligibleMap.get(row.roundId) ?? null));

        return paginateSlice(items, query);
      });

      const get = Effect.fn("BallotsService.get")(function* (caller: BallotCaller["Service"], id: string) {
        const { access, ineligibleReason } = yield* resolveOne(caller, id);

        if (access.status === "draft" || ineligibleReason !== null) {
          return {
            ballot: toBallot(access, ineligibleReason),
            entries: [],
            votes: [],
            stars: [],
          } satisfies BallotDetail;
        }

        const entries = yield* loadEntriesForAccess(access);
        const validEntryIds = new Set(entries.map((entry) => entry.id));

        const emptyStars: Array<BallotStar> = [];

        const concurrency = yield* database.concurrency;

        const [voteRows, starRows] = access.ballotId
          ? yield* Effect.all(
              [
                database.query((db) =>
                  db
                    .select({ entry_id: votes.entryId, rank: votes.rank, note: votes.note })
                    .from(votes)
                    .where(eq(votes.ballotId, access.ballotId!))
                    .orderBy(sql`${votes.rank} asc nulls last`, asc(votes.createdAt), asc(votes.id)),
                ),
                access.jurorId
                  ? database.query((db) =>
                      db
                        .select({ entry_id: ballotStars.entryId, stars: ballotStars.stars })
                        .from(ballotStars)
                        .where(eq(ballotStars.ballotId, access.ballotId!)),
                    )
                  : Effect.succeed(emptyStars),
              ],
              { concurrency },
            )
          : [[], []];

        const filteredVotes = voteRows.filter((row) => validEntryIds.has(row.entry_id));
        const filteredStars = starRows.filter((row) => validEntryIds.has(row.entry_id));

        return {
          ballot: toBallot({ ...access, votesCount: filteredVotes.length }, null),
          entries,
          votes: filteredVotes,
          stars: filteredStars,
        } satisfies BallotDetail;
      });

      const requireMutable = (access: ResolvedRoundAccess, ineligibleReason: BallotIneligibleReason | null) =>
        Effect.gen(function* () {
          if (!isRoundOpen(access)) {
            return yield* new RoundNotOpen();
          }

          if (ineligibleReason !== null) {
            return yield* new BallotIneligible({ reason: ineligibleReason });
          }

          if (access.submittedAt !== null) {
            return yield* new BallotSubmitted();
          }
        });

      const verifyEntryInRound = Effect.fn("BallotsService.verifyEntryInRound")(function* (
        access: ResolvedRoundAccess,
        entryId: string,
      ) {
        const filters = [
          eq(roundEntries.id, entryId),
          eq(roundEntries.roundId, access.roundId),
          sql`(${roundEntries.submissionId} is null or ${topics.deletedAt} is null)`,
        ];

        if (access.participantId) {
          filters.push(ne(roundEntries.participantId, access.participantId));
        }

        const entry = yield* database.firstRow((db) =>
          db
            .select({ id: roundEntries.id })
            .from(roundEntries)
            .innerJoin(
              participants,
              and(eq(participants.id, roundEntries.participantId), isNull(participants.deletedAt)),
            )
            .leftJoin(submissions, eq(submissions.id, roundEntries.submissionId))
            .leftJoin(topics, eq(topics.id, submissions.topicId))
            .where(and(...filters)),
        );

        if (!entry) {
          return yield* new EntryNotFound();
        }
      });

      const pruneOrphanedVotes = Effect.fn("BallotsService.pruneOrphanedVotes")(function* (
        ballotId: string,
        ranking: RoundRanking,
      ) {
        const orphaned = yield* database.query((db) =>
          db
            .select({ id: votes.id })
            .from(votes)
            .innerJoin(roundEntries, eq(roundEntries.id, votes.entryId))
            .innerJoin(participants, eq(participants.id, roundEntries.participantId))
            .leftJoin(submissions, eq(submissions.id, roundEntries.submissionId))
            .leftJoin(topics, eq(topics.id, submissions.topicId))
            .where(
              and(
                eq(votes.ballotId, ballotId),
                sql`(${participants.deletedAt} is not null or (${roundEntries.submissionId} is not null and ${topics.deletedAt} is not null))`,
              ),
            ),
        );

        if (orphaned.length === 0) {
          return;
        }

        yield* database.query((db) =>
          db.delete(votes).where(
            inArray(
              votes.id,
              orphaned.map((row) => row.id),
            ),
          ),
        );

        if (ranking === "ranked") {
          yield* compactBallotRanks(database, ballotId);
        }
      });

      const vote = Effect.fn("BallotsService.vote")(function* (
        caller: BallotCaller["Service"],
        id: string,
        entryId: string,
        input: VoteInput,
      ) {
        const { access, ineligibleReason } = yield* resolveOne(caller, id);
        yield* requireMutable(access, ineligibleReason);

        if (input.favorite !== undefined && access.ranking !== "favorite") {
          return yield* new VoteInvalid({ reason: "favorite_not_allowed" });
        }

        yield* verifyEntryInRound(access, entryId);

        const noteValue = access.jurorId ? (input.note ?? null) : null;

        return yield* database.transaction(
          Effect.gen(function* () {
            const ballotId = yield* ensureBallotId(access);

            // Re-check submission lock inside transaction.
            const locked = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({ submittedAt: ballots.submittedAt })
                  .from(ballots)
                  .where(eq(ballots.id, ballotId))
                  .for("update"),
              () => new BallotNotFound(),
            );

            if (locked.submittedAt !== null) {
              return yield* new BallotSubmitted();
            }

            yield* pruneOrphanedVotes(ballotId, access.ranking);

            const existingVotes = yield* database.query((db) =>
              db
                .select({ id: votes.id, entryId: votes.entryId, rank: votes.rank, note: votes.note })
                .from(votes)
                .where(eq(votes.ballotId, ballotId))
                .orderBy(sql`${votes.rank} asc nulls last`, asc(votes.createdAt)),
            );

            const existing = existingVotes.find((row) => row.entryId === entryId);

            if (access.shortlistSize === 1) {
              if (!existing && existingVotes.length > 0) {
                yield* database.query((db) => db.delete(votes).where(eq(votes.ballotId, ballotId)));
              }

              if (existing) {
                const updated = yield* database.returningOne((db) =>
                  db
                    .update(votes)
                    .set({
                      note: input.note !== undefined ? noteValue : existing.note,
                    })
                    .where(eq(votes.id, existing.id))
                    .returning({ entry_id: votes.entryId, rank: votes.rank, note: votes.note }),
                );

                return updated;
              }

              return yield* database.returningOne((db) =>
                db
                  .insert(votes)
                  .values({ ballotId, entryId, rank: null, note: noteValue })
                  .returning({ entry_id: votes.entryId, rank: votes.rank, note: votes.note }),
              );
            }

            if (!existing && existingVotes.length >= access.shortlistSize) {
              return yield* new VoteLimitReached();
            }

            if (access.ranking === "favorite" && input.favorite === true) {
              yield* database.query((db) =>
                db
                  .update(votes)
                  .set({ rank: null })
                  .where(and(eq(votes.ballotId, ballotId), eq(votes.rank, 1), ne(votes.entryId, entryId))),
              );
            }

            if (existing) {
              const nextRank =
                access.ranking === "favorite" && input.favorite !== undefined
                  ? input.favorite
                    ? 1
                    : null
                  : existing.rank;

              const nextNote = input.note !== undefined ? noteValue : existing.note;

              return yield* database.returningOne((db) =>
                db
                  .update(votes)
                  .set({ rank: nextRank, note: nextNote })
                  .where(eq(votes.id, existing.id))
                  .returning({ entry_id: votes.entryId, rank: votes.rank, note: votes.note }),
              );
            }

            const nextRank =
              access.ranking === "ranked"
                ? existingVotes.length + 1
                : access.ranking === "favorite" && input.favorite === true
                  ? 1
                  : null;

            return yield* database.returningOne((db) =>
              db
                .insert(votes)
                .values({ ballotId, entryId, rank: nextRank, note: noteValue })
                .returning({ entry_id: votes.entryId, rank: votes.rank, note: votes.note }),
            );
          }),
        );
      });

      const unvote = Effect.fn("BallotsService.unvote")(function* (
        caller: BallotCaller["Service"],
        id: string,
        entryId: string,
      ) {
        const { access, ineligibleReason } = yield* resolveOne(caller, id);
        yield* requireMutable(access, ineligibleReason);

        if (!access.ballotId) {
          return;
        }

        const ballotId = access.ballotId;

        yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* database.firstRow((db) =>
              db
                .select({ submittedAt: ballots.submittedAt })
                .from(ballots)
                .where(eq(ballots.id, ballotId))
                .for("update"),
            );

            if (!locked) {
              return;
            }

            if (locked.submittedAt !== null) {
              return yield* new BallotSubmitted();
            }

            yield* database.query((db) =>
              db.delete(votes).where(and(eq(votes.ballotId, ballotId), eq(votes.entryId, entryId))),
            );

            if (access.ranking === "ranked") {
              yield* compactBallotRanks(database, ballotId);
            }
          }),
        );
      });

      const reorder = Effect.fn("BallotsService.reorder")(function* (
        caller: BallotCaller["Service"],
        id: string,
        entryIds: ReadonlyArray<string>,
      ) {
        const { access, ineligibleReason } = yield* resolveOne(caller, id);
        yield* requireMutable(access, ineligibleReason);

        if (access.ranking !== "ranked") {
          return yield* new VoteInvalid({ reason: "ranking_not_allowed" });
        }

        if (!access.ballotId) {
          if (entryIds.length === 0) {
            return { items: [] };
          }

          return yield* new VoteInvalid({ reason: "order_mismatch" });
        }

        const ballotId = access.ballotId;

        const items = yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({ submittedAt: ballots.submittedAt })
                  .from(ballots)
                  .where(eq(ballots.id, ballotId))
                  .for("update"),
              () => new BallotNotFound(),
            );

            if (locked.submittedAt !== null) {
              return yield* new BallotSubmitted();
            }

            yield* pruneOrphanedVotes(ballotId, access.ranking);

            const current = yield* database.query((db) =>
              db.select({ id: votes.id, entryId: votes.entryId }).from(votes).where(eq(votes.ballotId, ballotId)),
            );

            const uniqueInput = new Set(entryIds);

            if (
              uniqueInput.size !== entryIds.length ||
              current.length !== entryIds.length ||
              !current.every((row) => uniqueInput.has(row.entryId))
            ) {
              return yield* new VoteInvalid({ reason: "order_mismatch" });
            }

            const idByEntry = new Map(current.map((row) => [row.entryId, row.id]));

            yield* database.query((db) => db.update(votes).set({ rank: null }).where(eq(votes.ballotId, ballotId)));

            yield* applyVoteRanks(
              database,
              entryIds.map((entryId, index) => ({ id: idByEntry.get(entryId)!, rank: index + 1 })),
            );

            return yield* database.query((db) =>
              db
                .select({ entry_id: votes.entryId, rank: votes.rank, note: votes.note })
                .from(votes)
                .where(eq(votes.ballotId, ballotId))
                .orderBy(asc(votes.rank)),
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
        const { access, ineligibleReason } = yield* resolveOne(caller, id);
        yield* requireMutable(access, ineligibleReason);

        if (!access.jurorId) {
          return yield* new VoteInvalid({ reason: "stars_not_allowed" });
        }

        yield* verifyEntryInRound(access, entryId);

        return yield* database.transaction(
          Effect.gen(function* () {
            const ballotId = yield* ensureBallotId(access);

            const locked = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({ submittedAt: ballots.submittedAt })
                  .from(ballots)
                  .where(eq(ballots.id, ballotId))
                  .for("update"),
              () => new BallotNotFound(),
            );

            if (locked.submittedAt !== null) {
              return yield* new BallotSubmitted();
            }

            yield* database.query((db) =>
              db
                .insert(ballotStars)
                .values({ ballotId, entryId, stars })
                .onConflictDoUpdate({
                  target: [ballotStars.ballotId, ballotStars.entryId],
                  set: { stars, updatedAt: sql`now()` },
                }),
            );

            return { entry_id: entryId, stars } satisfies BallotStar;
          }),
        );
      });

      const clearStar = Effect.fn("BallotsService.clearStar")(function* (
        caller: BallotCaller["Service"],
        id: string,
        entryId: string,
      ) {
        const { access, ineligibleReason } = yield* resolveOne(caller, id);
        yield* requireMutable(access, ineligibleReason);

        if (!access.jurorId) {
          return yield* new VoteInvalid({ reason: "stars_not_allowed" });
        }

        if (!access.ballotId) {
          return;
        }

        const ballotId = access.ballotId;

        yield* database.query((db) =>
          db.delete(ballotStars).where(and(eq(ballotStars.ballotId, ballotId), eq(ballotStars.entryId, entryId))),
        );
      });

      const loadValidEntryIds = Effect.fn("BallotsService.loadValidEntryIds")(function* (access: ResolvedRoundAccess) {
        const filters = [eq(roundEntries.roundId, access.roundId)];

        if (access.participantId) {
          filters.push(ne(roundEntries.participantId, access.participantId));
        }

        if (access.target === "photo") {
          const rows = yield* database.query((db) =>
            db
              .select({ id: roundEntries.id })
              .from(roundEntries)
              .innerJoin(
                participants,
                and(eq(participants.id, roundEntries.participantId), isNull(participants.deletedAt)),
              )
              .innerJoin(submissions, eq(submissions.id, roundEntries.submissionId))
              .innerJoin(topics, and(eq(topics.id, submissions.topicId), isNull(topics.deletedAt)))
              .where(and(...filters)),
          );

          return new Set(rows.map((row) => row.id));
        }

        const rows = yield* database.query((db) =>
          db
            .select({ id: roundEntries.id })
            .from(roundEntries)
            .innerJoin(
              participants,
              and(eq(participants.id, roundEntries.participantId), isNull(participants.deletedAt)),
            )
            .leftJoin(submissions, eq(submissions.id, roundEntries.submissionId))
            .leftJoin(topics, eq(topics.id, submissions.topicId))
            .where(and(...filters, sql`(${roundEntries.submissionId} is null or ${topics.deletedAt} is null)`)),
        );

        return new Set(rows.map((row) => row.id));
      });

      const submit = Effect.fn("BallotsService.submit")(function* (caller: BallotCaller["Service"], id: string) {
        const { access, ineligibleReason } = yield* resolveOne(caller, id);
        yield* requireMutable(access, ineligibleReason);

        const validEntryIds = yield* loadValidEntryIds(access);
        const required = Math.min(access.shortlistSize, validEntryIds.size);

        const submitted = yield* database.transaction(
          Effect.gen(function* () {
            const ballotId = yield* ensureBallotId(access);

            const locked = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({ submittedAt: ballots.submittedAt })
                  .from(ballots)
                  .where(eq(ballots.id, ballotId))
                  .for("update"),
              () => new BallotNotFound(),
            );

            if (locked.submittedAt !== null) {
              return yield* new BallotSubmitted();
            }

            const ballotVotes = yield* database.query((db) =>
              db.select({ entryId: votes.entryId, rank: votes.rank }).from(votes).where(eq(votes.ballotId, ballotId)),
            );

            const liveVotes = ballotVotes.filter((row) => validEntryIds.has(row.entryId));

            if (liveVotes.length < required) {
              return yield* new BallotIncomplete({
                reason: "shortlist_incomplete",
                picked: liveVotes.length,
                required,
              });
            }

            if (access.ranking === "favorite" && required > 1 && !liveVotes.some((row) => row.rank === 1)) {
              return yield* new BallotIncomplete({
                reason: "favorite_required",
                picked: liveVotes.length,
                required,
              });
            }

            const updated = yield* database.returningOne((db) =>
              db
                .update(ballots)
                .set({ submittedAt: sql`now()` })
                .where(eq(ballots.id, ballotId))
                .returning({ submittedAt: ballots.submittedAt }),
            );

            return { submittedAt: updated.submittedAt, votesCount: liveVotes.length };
          }),
        );

        return toBallot({ ...access, submittedAt: submitted.submittedAt, votesCount: submitted.votesCount }, null);
      });

      return BallotsService.of({
        list,
        get,
        vote,
        unvote,
        reorder,
        setStar,
        clearStar,
        submit,
      });
    }),
  );
}
