import { and, asc, count, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import type { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import { paginateSlice } from "../kit/pagination.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { MediaService } from "../media/service.ts";
import { parseReference } from "../participants/ParticipantRepo.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import {
  compactRankedBallotsForRound,
  countEligibleCandidates,
  insertShuffledEntries,
  type MaterializedCandidate,
  queryEligibleCandidates,
} from "./entries.ts";
import {
  type Result,
  type ResultJurorVote,
  type Round,
  type RoundBatchCreate,
  type RoundBatchResult,
  RoundConfigInvalid,
  type RoundCreate,
  RoundEntryNotFound,
  RoundHasNoEntries,
  type RoundJurorSummary,
  RoundNotClosed,
  RoundNotFound,
  RoundNotOpenError,
  type RoundRanking,
  type RoundScope,
  type RoundStatus,
  RoundStarted,
  type RoundTarget,
  type RoundUpdate,
  type RoundVoter,
  RoundWindowInvalid,
  type VoterKind,
} from "./schemas.ts";

const {
  ballots,
  classes,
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

type RoundRow = {
  id: string;
  competitionId: string;
  name: string;
  position: number;
  voters: VoterKind;
  status: RoundStatus;
  target: RoundTarget;
  scope: RoundScope;
  topicId: string | null;
  classId: string | null;
  divisionId: string | null;
  sourceRoundId: string | null;
  shortlistSize: number;
  ranking: RoundRanking;
  openedAt: Date | null;
  closesAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const roundColumns = {
  id: rounds.id,
  competitionId: rounds.competitionId,
  name: rounds.name,
  position: rounds.position,
  voters: rounds.voters,
  status: rounds.status,
  target: rounds.target,
  scope: rounds.scope,
  topicId: rounds.topicId,
  classId: rounds.classId,
  divisionId: rounds.divisionId,
  sourceRoundId: rounds.sourceRoundId,
  shortlistSize: rounds.shortlistSize,
  ranking: rounds.ranking,
  openedAt: rounds.openedAt,
  closesAt: rounds.closesAt,
  closedAt: rounds.closedAt,
  createdAt: rounds.createdAt,
  updatedAt: rounds.updatedAt,
};

const deriveTarget = (opts: {
  readonly scope: RoundScope;
  readonly target: RoundTarget | undefined;
  readonly hasParticipantIds: boolean;
}): RoundTarget => {
  if (opts.scope === "class") {
    return "series";
  }

  if (opts.scope === "topic") {
    return "photo";
  }

  if (opts.scope === "custom") {
    return opts.target ?? (opts.hasParticipantIds ? "series" : "photo");
  }

  return opts.target ?? "photo";
};

const validateRoundConfig = (opts: {
  readonly voters: VoterKind;
  readonly scope: RoundScope;
  readonly target: RoundTarget;
  readonly topicId: string | null;
  readonly classId: string | null;
  readonly shortlistSize: number;
  readonly ranking: RoundRanking;
  readonly submissionIds: ReadonlyArray<string> | undefined;
  readonly participantIds: ReadonlyArray<string> | undefined;
  readonly jurorIds: ReadonlyArray<string> | undefined;
}): RoundConfigInvalid | null => {
  if (opts.shortlistSize === 1 && opts.ranking !== "none") {
    return new RoundConfigInvalid({ reason: "ranking_requires_multiple_picks" });
  }

  if (opts.voters === "participants" && opts.jurorIds && opts.jurorIds.length > 0) {
    return new RoundConfigInvalid({ reason: "jurors_not_allowed" });
  }

  if (opts.scope === "topic") {
    if (!opts.topicId) {
      return new RoundConfigInvalid({ reason: "topic_required" });
    }

    if (opts.classId !== null || opts.target !== "photo") {
      return new RoundConfigInvalid({ reason: "scope_refs_mismatch" });
    }
  } else if (opts.scope === "class") {
    if (!opts.classId) {
      return new RoundConfigInvalid({ reason: "class_required" });
    }

    if (opts.topicId !== null || opts.target !== "series") {
      return new RoundConfigInvalid({ reason: "scope_refs_mismatch" });
    }
  } else if (opts.topicId !== null || opts.classId !== null) {
    return new RoundConfigInvalid({ reason: "scope_refs_mismatch" });
  }

  if (opts.scope === "custom") {
    const hasSub = (opts.submissionIds?.length ?? 0) > 0;
    const hasPart = (opts.participantIds?.length ?? 0) > 0;

    if (!hasSub && !hasPart) {
      return new RoundConfigInvalid({ reason: "custom_entries_required" });
    }

    if (hasSub && hasPart) {
      return new RoundConfigInvalid({ reason: "custom_entries_target_mismatch" });
    }

    if (opts.target === "photo" && !hasSub) {
      return new RoundConfigInvalid({ reason: "custom_entries_target_mismatch" });
    }

    if (opts.target === "series" && !hasPart) {
      return new RoundConfigInvalid({ reason: "custom_entries_target_mismatch" });
    }
  } else if ((opts.submissionIds?.length ?? 0) > 0 || (opts.participantIds?.length ?? 0) > 0) {
    return new RoundConfigInvalid({ reason: "scope_refs_mismatch" });
  }

  return null;
};

const isEffectivelyOpen = (row: Pick<RoundRow, "status" | "closesAt">, now = new Date()): boolean =>
  row.status === "open" && (row.closesAt === null || row.closesAt.getTime() > now.getTime());

const sortResults = (items: ReadonlyArray<Result>): Array<Result> =>
  [...items].sort((a, b) => b.top_picks - a.top_picks || b.picks - a.picks || a.number - b.number);

export class RoundsService extends Context.Service<
  RoundsService,
  {
    readonly list: (
      caller: User,
      query?: { readonly competition_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Round>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Round, RoundNotFound>;
    readonly create: (
      caller: User,
      input: RoundCreate,
    ) => Effect.Effect<
      Round,
      | PermissionDenied
      | CompetitionNotFound
      | ClassNotFound
      | DivisionNotFound
      | RoundNotFound
      | RoundConfigInvalid
      | RoundHasNoEntries
      | RoundWindowInvalid
      | TopicNotFound
    >;
    readonly createBatch: (
      caller: User,
      input: RoundBatchCreate,
    ) => Effect.Effect<
      RoundBatchResult,
      PermissionDenied | CompetitionNotFound | TopicNotFound | ClassNotFound | DivisionNotFound | RoundConfigInvalid
    >;
    readonly update: (
      caller: User,
      id: string,
      patch: RoundUpdate,
    ) => Effect.Effect<
      Round,
      | PermissionDenied
      | RoundNotFound
      | TopicNotFound
      | ClassNotFound
      | DivisionNotFound
      | RoundStarted
      | RoundConfigInvalid
      | RoundWindowInvalid
    >;
    readonly open: (
      caller: User,
      id: string,
      closesAt: Date | null,
    ) => Effect.Effect<Round, PermissionDenied | RoundNotFound | RoundStarted | RoundHasNoEntries | RoundWindowInvalid>;
    readonly close: (
      caller: User,
      id: string,
    ) => Effect.Effect<Round, PermissionDenied | RoundNotFound | RoundNotOpenError>;
    readonly reopen: (
      caller: User,
      id: string,
      closesAt: Date | null | undefined,
    ) => Effect.Effect<Round, PermissionDenied | RoundNotFound | RoundNotClosed | RoundWindowInvalid>;
    readonly setJurors: (
      caller: User,
      id: string,
      jurorIds: ReadonlyArray<string>,
    ) => Effect.Effect<Round, PermissionDenied | RoundNotFound | RoundConfigInvalid>;
    readonly unlockJurorBallot: (
      caller: User,
      id: string,
      jurorId: string,
    ) => Effect.Effect<Round, PermissionDenied | RoundNotFound | RoundNotOpenError>;
    readonly syncEntries: (
      caller: User,
      id: string,
    ) => Effect.Effect<Round, PermissionDenied | RoundNotFound | RoundNotOpenError | RoundConfigInvalid>;
    readonly removeEntry: (
      caller: User,
      id: string,
      entryId: string,
    ) => Effect.Effect<void, PermissionDenied | RoundNotFound | RoundEntryNotFound>;
    readonly remove: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | RoundNotFound>;
    readonly results: (caller: User, id: string, query?: PageParams) => Effect.Effect<Paginated<Result>, RoundNotFound>;
    readonly voters: (
      caller: User,
      id: string,
      query?: PageParams & { readonly query?: string },
    ) => Effect.Effect<Paginated<RoundVoter>, RoundNotFound>;
  }
>()("blikka/rounds/RoundsService") {
  static readonly layer = Layer.effect(
    RoundsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const media = yield* MediaService;
      const { authorize, authorizeCompetition, selectAccessibleCompetitionIds } = yield* PermissionsService;
      const { hasLiveClass, hasLiveDivision } = yield* CompetitionRepo;
      const { hasLiveTopic } = yield* TopicRepo;

      const readable = (caller: User) =>
        and(
          inArray(rounds.competitionId, selectAccessibleCompetitionIds(caller, "judging:read")),
          isNull(rounds.deletedAt),
        );

      const loadRoundRow = (id: string) =>
        database.firstRowOrFail(
          (db) =>
            db
              .select({
                ...roundColumns,
                organizationId: model.competitions.organizationId,
              })
              .from(rounds)
              .innerJoin(model.competitions, eq(model.competitions.id, rounds.competitionId))
              .where(and(eq(rounds.id, id), isNull(rounds.deletedAt), isNull(model.competitions.deletedAt))),
          () => new RoundNotFound(),
        );

      const loadWritableRound = Effect.fn("RoundsService.loadWritableRound")(function* (caller: User, id: string) {
        const row = yield* loadRoundRow(id);

        yield* authorize(caller, "judging:write", row.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => new RoundNotFound()),
        );

        return row;
      });

      const verifyScopeRefs = Effect.fn("RoundsService.verifyScopeRefs")(function* (
        competitionId: string,
        refs: { topicId: string | null; classId: string | null; divisionId: string | null },
      ) {
        if (refs.topicId && !(yield* hasLiveTopic(competitionId, refs.topicId))) {
          return yield* new TopicNotFound();
        }

        if (refs.classId && !(yield* hasLiveClass(competitionId, refs.classId))) {
          return yield* new ClassNotFound();
        }

        if (refs.divisionId && !(yield* hasLiveDivision(competitionId, refs.divisionId))) {
          return yield* new DivisionNotFound();
        }
      });

      const verifyJurors = Effect.fn("RoundsService.verifyJurors")(function* (
        competitionId: string,
        jurorIds: ReadonlyArray<string>,
      ) {
        const uniqueIds = [...new Set(jurorIds)];

        if (uniqueIds.length === 0) {
          const empty: Array<string> = [];

          return empty;
        }

        const existing = yield* database.query((db) =>
          db
            .select({ id: jurors.id })
            .from(jurors)
            .where(
              and(eq(jurors.competitionId, competitionId), inArray(jurors.id, uniqueIds), isNull(jurors.revokedAt)),
            ),
        );

        if (existing.length !== uniqueIds.length) {
          return yield* new RoundConfigInvalid({ reason: "juror_not_found" });
        }

        return uniqueIds;
      });

      const resolveCustomCandidates = Effect.fn("RoundsService.resolveCustomCandidates")(function* (
        competitionId: string,
        target: RoundTarget,
        submissionIds: ReadonlyArray<string> | undefined,
        participantIds: ReadonlyArray<string> | undefined,
      ) {
        if (target === "photo") {
          const uniqueIds = [...new Set(submissionIds ?? [])];

          if (uniqueIds.length === 0) {
            return yield* new RoundConfigInvalid({ reason: "custom_entries_required" });
          }

          const rows = yield* database.query((db) =>
            db
              .select({ submissionId: submissions.id, participantId: submissions.participantId })
              .from(submissions)
              .innerJoin(participants, eq(participants.id, submissions.participantId))
              .innerJoin(topics, eq(topics.id, submissions.topicId))
              .where(
                and(
                  eq(participants.competitionId, competitionId),
                  inArray(submissions.id, uniqueIds),
                  isNull(participants.deletedAt),
                  isNull(topics.deletedAt),
                ),
              ),
          );

          if (rows.length !== uniqueIds.length) {
            return yield* new RoundConfigInvalid({ reason: "custom_entry_not_found" });
          }

          return rows.map((row): MaterializedCandidate => ({
            participantId: row.participantId,
            submissionId: row.submissionId,
          }));
        }

        const uniqueIds = [...new Set(participantIds ?? [])];

        if (uniqueIds.length === 0) {
          return yield* new RoundConfigInvalid({ reason: "custom_entries_required" });
        }

        const rows = yield* database.query((db) =>
          db
            .select({ participantId: participants.id })
            .from(participants)
            .where(
              and(
                eq(participants.competitionId, competitionId),
                inArray(participants.id, uniqueIds),
                isNull(participants.deletedAt),
                isNotNull(participants.registeredAt),
              ),
            ),
        );

        if (rows.length !== uniqueIds.length) {
          return yield* new RoundConfigInvalid({ reason: "custom_entry_not_found" });
        }

        return rows.map((row): MaterializedCandidate => ({ participantId: row.participantId, submissionId: null }));
      });

      const hydrateRounds = Effect.fn("RoundsService.hydrateRounds")(function* (rows: ReadonlyArray<RoundRow>) {
        if (rows.length === 0) {
          const empty: Array<Round> = [];

          return empty;
        }

        const roundIds = rows.map((row) => row.id);
        const competitionIds = [...new Set(rows.map((row) => row.competitionId))];
        const concurrency = yield* database.concurrency;

        const draftRuleKey = (row: RoundRow) =>
          `${row.competitionId}|${row.target}|${row.scope}|${row.topicId ?? ""}|${row.classId ?? ""}|${row.divisionId ?? ""}`;

        const uniqueDraftRules = new Map<string, RoundRow>();

        for (const row of rows) {
          if (row.status === "draft" && row.scope !== "custom") {
            const key = draftRuleKey(row);

            if (!uniqueDraftRules.has(key)) {
              uniqueDraftRules.set(key, row);
            }
          }
        }

        const [jurorRows, entryCountRows, submittedCountRows, participantCountRows, draftCountEntries] =
          yield* Effect.all(
            [
              database.query((db) =>
                db
                  .select({
                    roundId: roundJurors.roundId,
                    jurorId: jurors.id,
                    name: jurors.name,
                    email: jurors.email,
                    lastSeenAt: jurors.lastSeenAt,
                    submittedAt: ballots.submittedAt,
                    votes: sql<number>`coalesce((
                  select count(*)::int from ${votes} v
                  inner join ${roundEntries} re on re.id = v.entry_id
                  inner join ${participants} p on p.id = re.participant_id and p.deleted_at is null
                  where v.ballot_id = ${ballots.id}
                ), 0)`,
                  })
                  .from(roundJurors)
                  .innerJoin(jurors, and(eq(jurors.id, roundJurors.jurorId), isNull(jurors.revokedAt)))
                  .leftJoin(ballots, and(eq(ballots.roundId, roundJurors.roundId), eq(ballots.jurorId, jurors.id)))
                  .where(inArray(roundJurors.roundId, roundIds))
                  .orderBy(asc(roundJurors.assignedAt), asc(jurors.name)),
              ),
              database.query((db) =>
                db
                  .select({
                    roundId: roundEntries.roundId,
                    total: count(),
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
                      inArray(roundEntries.roundId, roundIds),
                      sql`(${roundEntries.submissionId} is null or ${topics.deletedAt} is null)`,
                    ),
                  )
                  .groupBy(roundEntries.roundId),
              ),
              database.query((db) =>
                db
                  .select({
                    roundId: ballots.roundId,
                    total: count(),
                  })
                  .from(ballots)
                  .leftJoin(jurors, eq(jurors.id, ballots.jurorId))
                  .leftJoin(participants, eq(participants.id, ballots.participantId))
                  .where(
                    and(
                      inArray(ballots.roundId, roundIds),
                      isNotNull(ballots.submittedAt),
                      sql`(${ballots.jurorId} is null or ${jurors.revokedAt} is null)`,
                      sql`(${ballots.participantId} is null or ${participants.deletedAt} is null)`,
                    ),
                  )
                  .groupBy(ballots.roundId),
              ),
              database.query((db) =>
                db
                  .select({
                    competitionId: participants.competitionId,
                    total: count(),
                  })
                  .from(participants)
                  .where(
                    and(
                      inArray(participants.competitionId, competitionIds),
                      isNull(participants.deletedAt),
                      isNotNull(participants.registeredAt),
                    ),
                  )
                  .groupBy(participants.competitionId),
              ),
              Effect.forEach(
                [...uniqueDraftRules.entries()],
                ([key, rule]) => countEligibleCandidates(database, rule).pipe(Effect.map((n) => [key, n] as const)),
                { concurrency },
              ),
            ],
            { concurrency },
          );

        const jurorsByRound = new Map<string, Array<RoundJurorSummary>>();

        for (const row of jurorRows) {
          const list = jurorsByRound.get(row.roundId) ?? [];
          list.push({
            juror_id: row.jurorId,
            name: row.name,
            email: row.email,
            last_seen_at: row.lastSeenAt,
            votes: row.votes,
            submitted_at: row.submittedAt,
          });
          jurorsByRound.set(row.roundId, list);
        }

        const entryCountByRound = new Map(entryCountRows.map((row) => [row.roundId, row.total]));
        const submittedByRound = new Map(submittedCountRows.map((row) => [row.roundId, row.total]));
        const participantsByComp = new Map(participantCountRows.map((row) => [row.competitionId, row.total]));
        const draftCountByKey = new Map(draftCountEntries);

        return rows.map((row): Round => {
          const materializedCount = entryCountByRound.get(row.id) ?? 0;

          const entries =
            row.status === "draft" && row.scope !== "custom"
              ? (draftCountByKey.get(draftRuleKey(row)) ?? 0)
              : materializedCount;

          const assignedJurors = jurorsByRound.get(row.id) ?? [];

          const eligibleVoters =
            row.voters === "jury" ? assignedJurors.length : (participantsByComp.get(row.competitionId) ?? 0);

          const voted =
            row.voters === "jury"
              ? assignedJurors.filter((juror) => juror.submitted_at !== null).length
              : (submittedByRound.get(row.id) ?? 0);

          return {
            id: row.id,
            competition_id: row.competitionId,
            name: row.name,
            position: row.position,
            voters: row.voters,
            status: row.status,
            target: row.target,
            scope: row.scope,
            topic_id: row.topicId,
            class_id: row.classId,
            division_id: row.divisionId,
            source_round_id: row.sourceRoundId,
            shortlist_size: row.shortlistSize,
            ranking: row.ranking,
            opened_at: row.openedAt,
            closes_at: row.closesAt,
            closed_at: row.closedAt,
            entries,
            eligible_voters: eligibleVoters,
            voted,
            jurors: assignedJurors,
            created_at: row.createdAt,
            updated_at: row.updatedAt,
          };
        });
      });

      const hydrateOne = (row: RoundRow) => hydrateRounds([row]).pipe(Effect.map((items) => items[0]!));

      const nextPosition = (competitionId: string) =>
        database
          .firstRow((db) =>
            db
              .select({ maxPos: sql<number>`coalesce(max(${rounds.position}), 0)::int` })
              .from(rounds)
              .where(and(eq(rounds.competitionId, competitionId), isNull(rounds.deletedAt))),
          )
          .pipe(Effect.map((row) => (row?.maxPos ?? 0) + 1));

      const list = Effect.fn("RoundsService.list")(function* (
        caller: User,
        query?: { readonly competition_id?: string } & PageParams,
      ) {
        const filters = [readable(caller)];

        if (query?.competition_id) {
          filters.push(eq(rounds.competitionId, query.competition_id));
        }

        const where = and(...filters);

        const page = yield* database.paginate(query, {
          count: (db) => db.select({ count: count() }).from(rounds).where(where),
          items: (db, { limit, offset }) =>
            db
              .select(roundColumns)
              .from(rounds)
              .where(where)
              .orderBy(asc(rounds.position), asc(rounds.createdAt), asc(rounds.id))
              .limit(limit)
              .offset(offset),
        });

        const items = yield* hydrateRounds(page.items);

        return { items, pagination: page.pagination };
      });

      const get = Effect.fn("RoundsService.get")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(roundColumns)
              .from(rounds)
              .where(and(eq(rounds.id, id), readable(caller))),
          () => new RoundNotFound(),
        );

        return yield* hydrateOne(row);
      });

      const create = Effect.fn("RoundsService.create")(function* (caller: User, input: RoundCreate) {
        yield* authorizeCompetition(caller, "judging:write", input.competition_id);

        const target = deriveTarget({
          scope: input.scope,
          target: input.target,
          hasParticipantIds: (input.participant_ids?.length ?? 0) > 0,
        });

        const ranking = input.ranking ?? "none";
        const topicId = input.topic_id ?? null;
        const classId = input.class_id ?? null;
        const divisionId = input.division_id ?? null;
        const sourceRoundId = input.source_round_id ?? null;
        const closesAt = input.closes_at ?? null;

        const configError = validateRoundConfig({
          voters: input.voters,
          scope: input.scope,
          target,
          topicId,
          classId,
          shortlistSize: input.shortlist_size,
          ranking,
          submissionIds: input.submission_ids,
          participantIds: input.participant_ids,
          jurorIds: input.juror_ids,
        });

        if (configError) {
          return yield* configError;
        }

        if (closesAt && closesAt.getTime() <= Date.now()) {
          return yield* new RoundWindowInvalid();
        }

        yield* verifyScopeRefs(input.competition_id, { topicId, classId, divisionId });

        if (sourceRoundId) {
          const source = yield* database.firstRow((db) =>
            db
              .select({ id: rounds.id })
              .from(rounds)
              .where(
                and(
                  eq(rounds.id, sourceRoundId),
                  eq(rounds.competitionId, input.competition_id),
                  isNull(rounds.deletedAt),
                ),
              ),
          );

          if (!source) {
            return yield* new RoundNotFound();
          }
        }

        const validJurorIds =
          input.voters === "jury" && input.juror_ids ? yield* verifyJurors(input.competition_id, input.juror_ids) : [];

        const customCandidates =
          input.scope === "custom"
            ? yield* resolveCustomCandidates(input.competition_id, target, input.submission_ids, input.participant_ids)
            : [];

        const row = yield* database.transaction(
          Effect.gen(function* () {
            const position = yield* nextPosition(input.competition_id);
            const openNow = input.open === true;

            const candidatesToInsert: ReadonlyArray<MaterializedCandidate> =
              openNow && input.scope !== "custom"
                ? yield* queryEligibleCandidates(database, {
                    competitionId: input.competition_id,
                    target,
                    scope: input.scope,
                    topicId,
                    classId,
                    divisionId,
                  })
                : customCandidates;

            if (openNow && candidatesToInsert.length === 0) {
              return yield* new RoundHasNoEntries();
            }

            const now = new Date();

            const created = yield* database.returningOne((db) =>
              db
                .insert(rounds)
                .values({
                  competitionId: input.competition_id,
                  name: input.name,
                  position,
                  voters: input.voters,
                  status: openNow ? "open" : "draft",
                  target,
                  scope: input.scope,
                  topicId,
                  classId,
                  divisionId,
                  sourceRoundId,
                  shortlistSize: input.shortlist_size,
                  ranking,
                  openedAt: openNow ? now : null,
                  closesAt,
                  closedAt: null,
                })
                .returning(roundColumns),
            );

            if (validJurorIds.length > 0) {
              yield* database.query((db) =>
                db
                  .insert(roundJurors)
                  .values(validJurorIds.map((jurorId) => ({ roundId: created.id, jurorId })))
                  .onConflictDoNothing(),
              );
            }

            if (input.scope === "custom" || openNow) {
              yield* insertShuffledEntries(database, created.id, candidatesToInsert);
            }

            return created;
          }),
        );

        return yield* hydrateOne(row);
      });

      const createBatch = Effect.fn("RoundsService.createBatch")(function* (caller: User, input: RoundBatchCreate) {
        yield* authorizeCompetition(caller, "judging:write", input.competition_id);

        const requestedTopicIds = [...new Set(input.rounds.flatMap((item) => (item.topic_id ? [item.topic_id] : [])))];
        const requestedClassIds = [...new Set(input.rounds.flatMap((item) => (item.class_id ? [item.class_id] : [])))];

        const requestedDivisionIds = [
          ...new Set(input.rounds.flatMap((item) => (item.division_id ? [item.division_id] : []))),
        ];

        const requestedJurorIds = [
          ...new Set(input.rounds.flatMap((item) => (item.voters === "jury" && item.juror_ids ? item.juror_ids : []))),
        ];

        const concurrency = yield* database.concurrency;
        const emptyIds: ReadonlyArray<{ id: string }> = [];

        const [topicRows, classRows, divisionRows, jurorRows] = yield* Effect.all(
          [
            requestedTopicIds.length > 0
              ? database.query((db) =>
                  db
                    .select({ id: topics.id })
                    .from(topics)
                    .where(
                      and(
                        eq(topics.competitionId, input.competition_id),
                        inArray(topics.id, requestedTopicIds),
                        isNull(topics.deletedAt),
                      ),
                    ),
                )
              : Effect.succeed(emptyIds),
            requestedClassIds.length > 0
              ? database.query((db) =>
                  db
                    .select({ id: classes.id })
                    .from(classes)
                    .where(
                      and(
                        eq(classes.competitionId, input.competition_id),
                        inArray(classes.id, requestedClassIds),
                        isNull(classes.deletedAt),
                      ),
                    ),
                )
              : Effect.succeed(emptyIds),
            requestedDivisionIds.length > 0
              ? database.query((db) =>
                  db
                    .select({ id: divisions.id })
                    .from(divisions)
                    .where(
                      and(
                        eq(divisions.competitionId, input.competition_id),
                        inArray(divisions.id, requestedDivisionIds),
                        isNull(divisions.deletedAt),
                      ),
                    ),
                )
              : Effect.succeed(emptyIds),
            requestedJurorIds.length > 0
              ? database.query((db) =>
                  db
                    .select({ id: jurors.id })
                    .from(jurors)
                    .where(
                      and(
                        eq(jurors.competitionId, input.competition_id),
                        inArray(jurors.id, requestedJurorIds),
                        isNull(jurors.revokedAt),
                      ),
                    ),
                )
              : Effect.succeed(emptyIds),
          ],
          { concurrency },
        );

        const liveTopicIds = new Set(topicRows.map((row) => row.id));
        const liveClassIds = new Set(classRows.map((row) => row.id));
        const liveDivisionIds = new Set(divisionRows.map((row) => row.id));
        const liveJurorIds = new Set(jurorRows.map((row) => row.id));

        const prepared = yield* Effect.forEach(
          input.rounds,
          (item) =>
            Effect.gen(function* () {
              const target = deriveTarget({
                scope: item.scope,
                target: item.target,
                hasParticipantIds: false,
              });

              const ranking = item.ranking ?? "none";
              const topicId = item.topic_id ?? null;
              const classId = item.class_id ?? null;
              const divisionId = item.division_id ?? null;

              const configError = validateRoundConfig({
                voters: item.voters,
                scope: item.scope,
                target,
                topicId,
                classId,
                shortlistSize: item.shortlist_size,
                ranking,
                submissionIds: undefined,
                participantIds: undefined,
                jurorIds: item.juror_ids,
              });

              if (configError) {
                return yield* configError;
              }

              if (topicId && !liveTopicIds.has(topicId)) {
                return yield* new TopicNotFound();
              }

              if (classId && !liveClassIds.has(classId)) {
                return yield* new ClassNotFound();
              }

              if (divisionId && !liveDivisionIds.has(divisionId)) {
                return yield* new DivisionNotFound();
              }

              const jurorIds = item.voters === "jury" && item.juror_ids ? [...new Set(item.juror_ids)] : [];

              if (jurorIds.some((jurorId) => !liveJurorIds.has(jurorId))) {
                return yield* new RoundConfigInvalid({ reason: "juror_not_found" });
              }

              return {
                name: item.name,
                voters: item.voters,
                scope: item.scope,
                target,
                topicId,
                classId,
                divisionId,
                shortlistSize: item.shortlist_size,
                ranking,
                jurorIds,
              };
            }),
          { concurrency: 1 },
        );

        const createdRows = yield* database.transaction(
          Effect.gen(function* () {
            const basePosition = yield* nextPosition(input.competition_id);

            const inserted = yield* database.query((db) =>
              db
                .insert(rounds)
                .values(
                  prepared.map((item, index) => ({
                    competitionId: input.competition_id,
                    name: item.name,
                    position: basePosition + index,
                    voters: item.voters,
                    status: "draft" as const,
                    target: item.target,
                    scope: item.scope,
                    topicId: item.topicId,
                    classId: item.classId,
                    divisionId: item.divisionId,
                    shortlistSize: item.shortlistSize,
                    ranking: item.ranking,
                  })),
                )
                .returning(roundColumns),
            );

            const jurorLinks = inserted.flatMap((row, index) =>
              prepared[index]!.jurorIds.map((jurorId) => ({ roundId: row.id, jurorId })),
            );

            if (jurorLinks.length > 0) {
              yield* database.query((db) => db.insert(roundJurors).values(jurorLinks).onConflictDoNothing());
            }

            return inserted;
          }),
        );

        const items = yield* hydrateRounds(createdRows);

        return { items };
      });

      const update = Effect.fn("RoundsService.update")(function* (caller: User, id: string, patch: RoundUpdate) {
        const existing = yield* loadWritableRound(caller, id);

        const touchesStructure =
          patch.voters !== undefined ||
          patch.scope !== undefined ||
          patch.target !== undefined ||
          patch.topic_id !== undefined ||
          patch.class_id !== undefined ||
          patch.division_id !== undefined ||
          patch.shortlist_size !== undefined ||
          patch.ranking !== undefined;

        if (touchesStructure && existing.status !== "draft") {
          return yield* new RoundStarted();
        }

        if (
          existing.scope === "custom" &&
          (patch.scope !== undefined ||
            patch.target !== undefined ||
            patch.topic_id !== undefined ||
            patch.class_id !== undefined)
        ) {
          return yield* new RoundConfigInvalid({ reason: "scope_refs_mismatch" });
        }

        const nextVoters = patch.voters ?? existing.voters;
        const nextScope: RoundScope = patch.scope ?? existing.scope;

        const nextTopicId =
          patch.topic_id !== undefined ? patch.topic_id : nextScope === "topic" ? existing.topicId : null;

        const nextClassId =
          patch.class_id !== undefined ? patch.class_id : nextScope === "class" ? existing.classId : null;

        const nextDivisionId = patch.division_id !== undefined ? patch.division_id : existing.divisionId;
        const nextShortlistSize = patch.shortlist_size ?? existing.shortlistSize;

        const nextRanking: RoundRanking =
          patch.ranking !== undefined ? patch.ranking : nextShortlistSize === 1 ? "none" : existing.ranking;

        const nextTarget: RoundTarget =
          nextScope === "custom"
            ? existing.target
            : deriveTarget({
                scope: nextScope,
                target: patch.target ?? (patch.scope !== undefined ? undefined : existing.target),
                hasParticipantIds: false,
              });

        if (nextScope !== "custom") {
          const configError = validateRoundConfig({
            voters: nextVoters,
            scope: nextScope,
            target: nextTarget,
            topicId: nextTopicId,
            classId: nextClassId,
            shortlistSize: nextShortlistSize,
            ranking: nextRanking,
            submissionIds: undefined,
            participantIds: undefined,
            jurorIds: undefined,
          });

          if (configError) {
            return yield* configError;
          }
        } else if (nextShortlistSize === 1 && nextRanking !== "none") {
          return yield* new RoundConfigInvalid({ reason: "ranking_requires_multiple_picks" });
        }

        const nextClosesAt = patch.closes_at !== undefined ? patch.closes_at : existing.closesAt;

        if (patch.closes_at !== undefined && patch.closes_at !== null && patch.closes_at.getTime() <= Date.now()) {
          return yield* new RoundWindowInvalid();
        }

        if (touchesStructure) {
          yield* verifyScopeRefs(existing.competitionId, {
            topicId: nextTopicId,
            classId: nextClassId,
            divisionId: nextDivisionId,
          });
        }

        const updated = yield* database.transaction(
          Effect.gen(function* () {
            if (existing.voters === "jury" && nextVoters === "participants") {
              yield* database.query((db) => db.delete(roundJurors).where(eq(roundJurors.roundId, id)));
            }

            return yield* database.returningOne((db) =>
              db
                .update(rounds)
                .set({
                  name: patch.name ?? existing.name,
                  position: patch.position ?? existing.position,
                  voters: nextVoters,
                  scope: nextScope,
                  target: nextTarget,
                  topicId: nextTopicId,
                  classId: nextClassId,
                  divisionId: nextDivisionId,
                  shortlistSize: nextShortlistSize,
                  ranking: nextRanking,
                  closesAt: nextClosesAt,
                })
                .where(eq(rounds.id, id))
                .returning(roundColumns),
            );
          }),
        );

        return yield* hydrateOne(updated);
      });

      const open = Effect.fn("RoundsService.open")(function* (caller: User, id: string, closesAt: Date | null) {
        const existing = yield* loadWritableRound(caller, id);

        if (existing.status !== "draft") {
          return yield* new RoundStarted();
        }

        if (closesAt && closesAt.getTime() <= Date.now()) {
          return yield* new RoundWindowInvalid();
        }

        const updated = yield* database.transaction(
          Effect.gen(function* () {
            if (existing.scope === "custom") {
              const existingCount = yield* database.firstRow((db) =>
                db
                  .select({ total: count() })
                  .from(roundEntries)
                  .innerJoin(
                    participants,
                    and(eq(participants.id, roundEntries.participantId), isNull(participants.deletedAt)),
                  )
                  .where(eq(roundEntries.roundId, id)),
              );

              if ((existingCount?.total ?? 0) === 0) {
                return yield* new RoundHasNoEntries();
              }
            } else {
              const candidates = yield* queryEligibleCandidates(database, existing);

              if (candidates.length === 0) {
                return yield* new RoundHasNoEntries();
              }

              yield* insertShuffledEntries(database, id, candidates);
            }

            const effectiveClosesAt =
              closesAt ?? (existing.closesAt && existing.closesAt.getTime() > Date.now() ? existing.closesAt : null);

            return yield* database.returningOne((db) =>
              db
                .update(rounds)
                .set({
                  status: "open",
                  openedAt: sql`now()`,
                  closedAt: null,
                  closesAt: effectiveClosesAt,
                })
                .where(eq(rounds.id, id))
                .returning(roundColumns),
            );
          }),
        );

        return yield* hydrateOne(updated);
      });

      const close = Effect.fn("RoundsService.close")(function* (caller: User, id: string) {
        const existing = yield* loadWritableRound(caller, id);

        if (existing.status !== "open") {
          return yield* new RoundNotOpenError();
        }

        const updated = yield* database.returningOne((db) =>
          db
            .update(rounds)
            .set({
              status: "closed",
              closedAt: sql`now()`,
            })
            .where(eq(rounds.id, id))
            .returning(roundColumns),
        );

        return yield* hydrateOne(updated);
      });

      const reopen = Effect.fn("RoundsService.reopen")(function* (
        caller: User,
        id: string,
        closesAt: Date | null | undefined,
      ) {
        const existing = yield* loadWritableRound(caller, id);

        if (existing.status === "draft" || isEffectivelyOpen(existing)) {
          return yield* new RoundNotClosed();
        }

        if (closesAt && closesAt.getTime() <= Date.now()) {
          return yield* new RoundWindowInvalid();
        }

        const nextClosesAt =
          closesAt !== undefined
            ? closesAt
            : existing.closesAt && existing.closesAt.getTime() > Date.now()
              ? existing.closesAt
              : null;

        const updated = yield* database.returningOne((db) =>
          db
            .update(rounds)
            .set({
              status: "open",
              closedAt: null,
              closesAt: nextClosesAt,
            })
            .where(eq(rounds.id, id))
            .returning(roundColumns),
        );

        return yield* hydrateOne(updated);
      });

      const setJurors = Effect.fn("RoundsService.setJurors")(function* (
        caller: User,
        id: string,
        jurorIds: ReadonlyArray<string>,
      ) {
        const existing = yield* loadWritableRound(caller, id);

        if (existing.voters !== "jury") {
          return yield* new RoundConfigInvalid({ reason: "jurors_not_allowed" });
        }

        const validJurorIds = yield* verifyJurors(existing.competitionId, jurorIds);

        yield* database.transaction(
          Effect.gen(function* () {
            yield* database.query((db) => db.delete(roundJurors).where(eq(roundJurors.roundId, id)));

            if (validJurorIds.length > 0) {
              yield* database.query((db) =>
                db
                  .insert(roundJurors)
                  .values(validJurorIds.map((jurorId) => ({ roundId: id, jurorId })))
                  .onConflictDoNothing(),
              );
            }
          }),
        );

        return yield* hydrateOne(existing);
      });

      const unlockJurorBallot = Effect.fn("RoundsService.unlockJurorBallot")(function* (
        caller: User,
        id: string,
        jurorId: string,
      ) {
        const existing = yield* loadWritableRound(caller, id);

        if (!isEffectivelyOpen(existing)) {
          return yield* new RoundNotOpenError();
        }

        yield* database.query((db) =>
          db
            .update(ballots)
            .set({ submittedAt: null })
            .where(and(eq(ballots.roundId, id), eq(ballots.jurorId, jurorId))),
        );

        return yield* hydrateOne(existing);
      });

      const syncEntries = Effect.fn("RoundsService.syncEntries")(function* (caller: User, id: string) {
        const existing = yield* loadWritableRound(caller, id);

        if (!isEffectivelyOpen(existing)) {
          return yield* new RoundNotOpenError();
        }

        if (existing.scope === "custom") {
          return yield* new RoundConfigInvalid({ reason: "sync_not_allowed_for_custom" });
        }

        yield* database.transaction(
          Effect.gen(function* () {
            const [candidates, currentRows] = yield* Effect.all(
              [
                queryEligibleCandidates(database, existing),
                database.query((db) =>
                  db
                    .select({
                      participantId: roundEntries.participantId,
                      submissionId: roundEntries.submissionId,
                      entryNumber: roundEntries.entryNumber,
                    })
                    .from(roundEntries)
                    .where(eq(roundEntries.roundId, id)),
                ),
              ],
              { concurrency: 1 },
            );

            const seen = new Set(
              currentRows.map((row) => (existing.target === "photo" ? row.submissionId : row.participantId)),
            );

            const missing = candidates.filter((candidate) => {
              const key = existing.target === "photo" ? candidate.submissionId : candidate.participantId;

              return key !== null && !seen.has(key);
            });

            if (missing.length === 0) {
              return;
            }

            const maxNumber = currentRows.reduce((max, row) => Math.max(max, row.entryNumber), 0);
            yield* insertShuffledEntries(database, id, missing, maxNumber + 1);
          }),
        );

        return yield* hydrateOne(existing);
      });

      const removeEntry = Effect.fn("RoundsService.removeEntry")(function* (caller: User, id: string, entryId: string) {
        yield* loadWritableRound(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            const removed = yield* database.firstRow((db) =>
              db
                .delete(roundEntries)
                .where(and(eq(roundEntries.id, entryId), eq(roundEntries.roundId, id)))
                .returning({ id: roundEntries.id }),
            );

            if (!removed) {
              return yield* new RoundEntryNotFound();
            }

            yield* compactRankedBallotsForRound(database, id);
          }),
        );
      });

      const remove = Effect.fn("RoundsService.remove")(function* (caller: User, id: string) {
        yield* loadWritableRound(caller, id);

        yield* database.query((db) =>
          db
            .update(rounds)
            .set({ deletedAt: sql`now()` })
            .where(eq(rounds.id, id)),
        );
      });

      const results = Effect.fn("RoundsService.results")(function* (caller: User, id: string, query?: PageParams) {
        const round = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(roundColumns)
              .from(rounds)
              .where(and(eq(rounds.id, id), readable(caller))),
          () => new RoundNotFound(),
        );

        const concurrency = yield* database.concurrency;

        const [entryRows, voteRows] = yield* Effect.all(
          [
            database.query((db) =>
              db
                .select({
                  entryId: roundEntries.id,
                  number: roundEntries.entryNumber,
                  participantId: participants.id,
                  participantFirstName: participants.firstName,
                  participantLastName: participants.lastName,
                  participantReference: participants.reference,
                  submissionId: roundEntries.submissionId,
                  topicId: topics.id,
                  topicName: topics.name,
                  topicPosition: topics.position,
                  classId: participants.classId,
                  divisionId: participants.divisionId,
                  photoObjectKey: photos.objectKey,
                })
                .from(roundEntries)
                .innerJoin(
                  participants,
                  and(eq(participants.id, roundEntries.participantId), isNull(participants.deletedAt)),
                )
                .leftJoin(submissions, eq(submissions.id, roundEntries.submissionId))
                .leftJoin(topics, eq(topics.id, submissions.topicId))
                .leftJoin(photos, eq(photos.id, submissions.photoId))
                .where(
                  and(
                    eq(roundEntries.roundId, id),
                    sql`(${roundEntries.submissionId} is null or ${topics.deletedAt} is null)`,
                  ),
                )
                .orderBy(asc(roundEntries.entryNumber)),
            ),
            // Only count votes from submitted ballots for results!
            database.query((db) =>
              db
                .select({
                  entryId: votes.entryId,
                  rank: votes.rank,
                  note: votes.note,
                  jurorId: ballots.jurorId,
                  jurorName: jurors.name,
                })
                .from(votes)
                .innerJoin(ballots, eq(ballots.id, votes.ballotId))
                .leftJoin(jurors, eq(jurors.id, ballots.jurorId))
                .leftJoin(participants, eq(participants.id, ballots.participantId))
                .where(
                  and(
                    eq(ballots.roundId, id),
                    isNotNull(ballots.submittedAt),
                    sql`(${ballots.jurorId} is null or ${jurors.revokedAt} is null)`,
                    sql`(${ballots.participantId} is null or ${participants.deletedAt} is null)`,
                  ),
                )
                .orderBy(sql`${votes.rank} asc nulls last`, asc(jurors.name), asc(votes.createdAt)),
            ),
          ],
          { concurrency },
        );

        if (entryRows.length === 0) {
          return paginateSlice([], query);
        }

        const photoCountsByParticipant = new Map<string, number>();
        const coverObjectKeyByParticipant = new Map<string, string>();

        if (round.target === "series") {
          const participantIds = [...new Set(entryRows.map((row) => row.participantId))];

          const seriesStats = yield* database.query((db) =>
            db
              .select({
                participantId: submissions.participantId,
                photoCount: count(),
                coverObjectKey: sql<
                  string | null
                >`(array_agg(${photos.objectKey} order by ${topics.position} asc, ${submissions.createdAt} asc) filter (where ${photos.objectKey} is not null))[1]`,
              })
              .from(submissions)
              .innerJoin(topics, and(eq(topics.id, submissions.topicId), isNull(topics.deletedAt)))
              .leftJoin(photos, eq(photos.id, submissions.photoId))
              .where(sql`${submissions.participantId} = any(${sql.param(participantIds)}::uuid[])`)
              .groupBy(submissions.participantId),
          );

          for (const row of seriesStats) {
            photoCountsByParticipant.set(row.participantId, row.photoCount);

            if (row.coverObjectKey !== null) {
              coverObjectKeyByParticipant.set(row.participantId, row.coverObjectKey);
            }
          }
        }

        const votesByEntry = new Map<string, { picks: number; topPicks: number; jurorVotes: Array<ResultJurorVote> }>();

        for (const vote of voteRows) {
          const bucket = votesByEntry.get(vote.entryId) ?? { picks: 0, topPicks: 0, jurorVotes: [] };
          bucket.picks += 1;

          if (vote.rank === 1) {
            bucket.topPicks += 1;
          }

          if (vote.jurorId && vote.jurorName) {
            bucket.jurorVotes.push({
              juror_id: vote.jurorId,
              juror_name: vote.jurorName,
              rank: vote.rank,
              note: vote.note,
            });
          }

          votesByEntry.set(vote.entryId, bucket);
        }

        const objectKeyByEntry = new Map<string, string | null>();

        const resultsList: Array<Result> = entryRows.map((entry) => {
          const stats = votesByEntry.get(entry.entryId);

          const objectKey =
            round.target === "series"
              ? (coverObjectKeyByParticipant.get(entry.participantId) ?? null)
              : entry.photoObjectKey;

          objectKeyByEntry.set(entry.entryId, objectKey);

          return {
            entry_id: entry.entryId,
            number: entry.number,
            participant_id: entry.participantId,
            participant_first_name: entry.participantFirstName,
            participant_last_name: entry.participantLastName,
            participant_reference: entry.participantReference,
            submission_id: entry.submissionId,
            topic_id: entry.topicId,
            topic_name: entry.topicName,
            topic_position: entry.topicPosition,
            class_id: entry.classId,
            division_id: entry.divisionId,
            thumb_url: null,
            view_url: null,
            photo_count: round.target === "series" ? (photoCountsByParticipant.get(entry.participantId) ?? 0) : 1,
            picks: stats?.picks ?? 0,
            top_picks: stats?.topPicks ?? 0,
            juror_votes: stats?.jurorVotes ?? [],
          };
        });

        const page = paginateSlice(sortResults(resultsList), query);

        const signedItems = yield* Effect.forEach(
          page.items,
          (item) =>
            Effect.gen(function* () {
              const objectKey = objectKeyByEntry.get(item.entry_id) ?? null;

              if (objectKey === null) {
                return item;
              }

              const [thumbUrl, viewUrl] = yield* Effect.all(
                [media.signUrl("thumb", objectKey), media.signUrl("view", objectKey)],
                { concurrency: 2 },
              );

              return {
                ...item,
                thumb_url: thumbUrl,
                view_url: viewUrl,
              };
            }),
          { concurrency: 16 },
        );

        return { items: signedItems, pagination: page.pagination };
      });

      const voters = Effect.fn("RoundsService.voters")(function* (
        caller: User,
        id: string,
        query?: PageParams & { readonly query?: string },
      ) {
        const round = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(roundColumns)
              .from(rounds)
              .where(and(eq(rounds.id, id), readable(caller))),
          () => new RoundNotFound(),
        );

        if (round.voters !== "participants") {
          return paginateSlice([], query);
        }

        const text = query?.query?.trim() ?? "";

        const competition = text
          ? yield* database.firstRow((db) =>
              db
                .select({ referencePrefix: model.competitions.referencePrefix })
                .from(model.competitions)
                .where(and(eq(model.competitions.id, round.competitionId), isNull(model.competitions.deletedAt))),
            )
          : null;

        const reference = text ? parseReference(competition?.referencePrefix ?? null, text.replace(/^#/, "")) : null;

        const search = text
          ? or(
              reference === null ? undefined : eq(participants.reference, reference),
              and(
                ...text
                  .split(/\s+/)
                  .map((word) =>
                    or(
                      sql`strpos(lower(${participants.firstName}), lower(${word})) > 0`,
                      sql`strpos(lower(${participants.lastName}), lower(${word})) > 0`,
                    ),
                  ),
              ),
            )
          : undefined;

        const where = and(
          eq(participants.competitionId, round.competitionId),
          isNull(participants.deletedAt),
          isNotNull(participants.registeredAt),
          search,
        );

        const page = yield* database.paginate(query, {
          count: (db) => db.select({ count: count() }).from(participants).where(where),
          items: (db, { limit, offset }) =>
            db
              .select({
                participant_id: participants.id,
                first_name: participants.firstName,
                last_name: participants.lastName,
                reference: participants.reference,
                voted_at: ballots.submittedAt,
              })
              .from(participants)
              .leftJoin(ballots, and(eq(ballots.roundId, id), eq(ballots.participantId, participants.id)))
              .where(where)
              .orderBy(
                sql`${ballots.submittedAt} is not null asc`,
                sql`${ballots.submittedAt} desc nulls last`,
                asc(participants.reference),
                asc(participants.id),
              )
              .limit(limit)
              .offset(offset),
        });

        return { items: page.items, pagination: page.pagination };
      });

      return RoundsService.of({
        list,
        get,
        create,
        createBatch,
        update,
        open,
        close,
        reopen,
        setJurors,
        unlockJurorBallot,
        syncEntries,
        removeEntry,
        remove,
        results,
        voters,
      });
    }),
  );
}
