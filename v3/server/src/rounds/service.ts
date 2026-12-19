import { and, count, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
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
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  type EntryScope,
  photoEntryFilters,
  photoEntryOrder,
  seriesEntryFilters,
  seriesEntryOrder,
} from "./entryQueries.ts";
import { RoundEnrollment } from "./RoundEnrollment.ts";
import { rank } from "./rank.ts";
import {
  type Result,
  type Round,
  type RoundBatchCreate,
  type RoundBatchResult,
  type RoundCreate,
  RoundEntriesInvalid,
  RoundHasNoEntries,
  RoundNotFound,
  type RoundRules,
  type RoundSplitBy,
  RoundStarted,
  type RoundTarget,
  type RoundUpdate,
  RoundWindowInvalid,
  SourceRoundNotClosed,
} from "./schemas.ts";

const { ballots, jurors, rounds, votes } = model;

type Row = {
  id: string;
  competitionId: string;
  name: string;
  target: RoundTarget;
  splitBy: RoundSplitBy;
  method: "pick" | "rating";
  maxVotes: number | null;
  favorite: boolean;
  scale: number | null;
  voters: "jury" | "participants";
  topicId: string | null;
  classId: string | null;
  divisionId: string | null;
  sourceRoundId: string | null;
  entryIds: Array<string> | null;
  opensAt: Date | null;
  closesAt: Date | null;
  entries: number;
  voted: number;
  createdAt: Date;
  updatedAt: Date;
};

export const rulesOf = (row: Pick<Row, "method" | "maxVotes" | "favorite" | "scale">): RoundRules =>
  row.method === "pick"
    ? { method: "pick", max_votes: row.maxVotes ?? 1, favorite: row.favorite }
    : { method: "rating", scale: row.scale === 10 ? 10 : 5, favorite: row.favorite };

const toRound = (row: Row): Round => ({
  id: row.id,
  competition_id: row.competitionId,
  name: row.name,
  target: row.target,
  split_by: row.splitBy,
  rules: rulesOf(row),
  voters: row.voters,
  topic_id: row.topicId,
  class_id: row.classId,
  division_id: row.divisionId,
  source_round_id: row.sourceRoundId,
  entry_ids: row.entryIds,
  opens_at: row.opensAt,
  closes_at: row.closesAt,
  entries: row.entries,
  voted: row.voted,
  created_at: row.createdAt,
  updated_at: row.updatedAt,
});

const ruleColumns = (rules: RoundRules) =>
  rules.method === "pick"
    ? { method: "pick" as const, maxVotes: rules.max_votes, favorite: rules.favorite, scale: null }
    : { method: "rating" as const, maxVotes: null, favorite: rules.favorite, scale: rules.scale };

const voterParticipant = alias(model.participants, "voter_participant");

export type WritableRound = {
  id: string;
  competitionId: string;
  organizationId: string;
  voters: "jury" | "participants";
  target: RoundTarget;
  splitBy: RoundSplitBy;
  opensAt: Date | null;
};

export type ResultsQueryParams = {
  readonly topic_id?: string;
  readonly class_id?: string;
  readonly division_id?: string;
} & PageParams;

const validateScope = (opts: {
  readonly target: RoundTarget;
  readonly splitBy: RoundSplitBy;
  readonly topicId: string | null;
  readonly classId: string | null;
  readonly divisionId: string | null;
  readonly sourceRoundId: string | null;
  readonly entryIds: ReadonlyArray<string> | null;
}): RoundEntriesInvalid | null => {
  const hasEntries = (opts.entryIds?.length ?? 0) > 0;

  if ((opts.sourceRoundId === null) !== !hasEntries) {
    return new RoundEntriesInvalid({ reason: "source_and_entries_mismatch" });
  }

  if (opts.sourceRoundId && (opts.splitBy !== "none" || opts.topicId || opts.classId || opts.divisionId)) {
    return new RoundEntriesInvalid({ reason: "source_with_filters" });
  }

  if (!opts.sourceRoundId && opts.target === "series" && (opts.splitBy === "topic" || opts.topicId)) {
    return new RoundEntriesInvalid({ reason: "series_with_topic" });
  }

  if (
    (opts.splitBy === "topic" && opts.topicId) ||
    (opts.splitBy === "class" && opts.classId) ||
    (opts.splitBy === "division" && opts.divisionId)
  ) {
    return new RoundEntriesInvalid({ reason: "split_with_same_filter" });
  }

  return null;
};

export class RoundsService extends Context.Service<
  RoundsService,
  {
    readonly list: (
      caller: User,
      query?: { readonly competition_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Round>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Round, RoundNotFound>;
    readonly writable: (caller: User, id: string) => Effect.Effect<WritableRound, PermissionDenied | RoundNotFound>;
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
      | RoundEntriesInvalid
      | RoundHasNoEntries
      | RoundWindowInvalid
      | TopicNotFound
      | SourceRoundNotClosed
    >;
    readonly createBatch: (
      caller: User,
      input: RoundBatchCreate,
    ) => Effect.Effect<
      RoundBatchResult,
      PermissionDenied | CompetitionNotFound | ClassNotFound | DivisionNotFound | TopicNotFound | RoundEntriesInvalid
    >;
    readonly update: (
      caller: User,
      id: string,
      patch: RoundUpdate,
    ) => Effect.Effect<
      Round,
      | PermissionDenied
      | RoundNotFound
      | RoundStarted
      | RoundWindowInvalid
      | RoundEntriesInvalid
      | TopicNotFound
      | ClassNotFound
      | DivisionNotFound
    >;
    readonly open: (
      caller: User,
      id: string,
      closesAt: Date | null,
    ) => Effect.Effect<Round, PermissionDenied | RoundNotFound | RoundWindowInvalid | RoundStarted | RoundHasNoEntries>;
    readonly remove: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | RoundNotFound>;
    readonly results: (
      caller: User,
      id: string,
      query?: ResultsQueryParams,
    ) => Effect.Effect<Paginated<Result>, RoundNotFound>;
  }
>()("blikka/rounds/RoundsService") {
  static readonly layer = Layer.effect(
    RoundsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const { authorize, authorizeCompetition, selectAccessibleCompetitionIds } = yield* PermissionsService;
      const { hasLiveClass, hasLiveDivision, lockCompetitionForShare } = yield* CompetitionRepo;
      const { hasLiveTopic } = yield* TopicRepo;
      const { enrollParticipantsInRound } = yield* RoundEnrollment;

      const entriesCountSql = sql<number>`(
        case
          when "rounds"."target" = 'series' then (
            select count(*)::int
            from ${model.participants} p
            where p.competition_id = "rounds"."competition_id"
              and p.deleted_at is null
              and ("rounds"."class_id" is null or p.class_id = "rounds"."class_id")
              and ("rounds"."division_id" is null or p.division_id = "rounds"."division_id")
              and ("rounds"."entry_ids" is null or p.id = any("rounds"."entry_ids"))
              and exists (
                select 1
                from ${model.submissions} s
                inner join ${model.topics} t on t.id = s.topic_id
                where s.participant_id = p.id and t.deleted_at is null
              )
          )
          else (
            select count(*)::int
            from ${model.submissions} s
            inner join ${model.participants} p on p.id = s.participant_id
            inner join ${model.topics} t on t.id = s.topic_id
            where p.competition_id = "rounds"."competition_id"
              and p.deleted_at is null
              and t.deleted_at is null
              and ("rounds"."topic_id" is null or s.topic_id = "rounds"."topic_id")
              and ("rounds"."class_id" is null or p.class_id = "rounds"."class_id")
              and ("rounds"."division_id" is null or p.division_id = "rounds"."division_id")
              and ("rounds"."entry_ids" is null or s.id = any("rounds"."entry_ids"))
          )
        end
      )`;

      const votedCountSql = sql<number>`(
        select count(distinct coalesce(b.juror_id, b.participant_id))::int
        from ${ballots} b
        left join ${jurors} j on j.id = b.juror_id
        left join ${model.participants} vp on vp.id = b.participant_id
        where b.round_id = "rounds"."id"
          and b.revoked_at is null
          and (b.juror_id is null or j.revoked_at is null)
          and (b.participant_id is null or vp.deleted_at is null)
          and exists (select 1 from ${votes} v where v.ballot_id = b.id)
      )`;

      const columns = {
        id: rounds.id,
        competitionId: rounds.competitionId,
        name: rounds.name,
        target: rounds.target,
        splitBy: rounds.splitBy,
        method: rounds.method,
        maxVotes: rounds.maxVotes,
        favorite: rounds.favorite,
        scale: rounds.scale,
        voters: rounds.voters,
        topicId: rounds.topicId,
        classId: rounds.classId,
        divisionId: rounds.divisionId,
        sourceRoundId: rounds.sourceRoundId,
        entryIds: rounds.entryIds,
        opensAt: rounds.opensAt,
        closesAt: rounds.closesAt,
        createdAt: rounds.createdAt,
        updatedAt: rounds.updatedAt,
        entries: entriesCountSql,
        voted: votedCountSql,
      };

      const countEligibleEntries = Effect.fn("RoundsService.countEligibleEntries")(function* (scope: EntryScope) {
        if (scope.target === "series") {
          const row = yield* database.firstRow((db) =>
            db
              .select({ n: count() })
              .from(model.participants)
              .where(and(...seriesEntryFilters(db, scope))),
          );

          return row?.n ?? 0;
        }

        const row = yield* database.firstRow((db) =>
          db
            .select({ n: count() })
            .from(model.submissions)
            .innerJoin(model.participants, eq(model.participants.id, model.submissions.participantId))
            .innerJoin(model.topics, eq(model.topics.id, model.submissions.topicId))
            .where(and(...photoEntryFilters(scope))),
        );

        return row?.n ?? 0;
      });

      const readable = (caller: User) =>
        and(
          inArray(rounds.competitionId, selectAccessibleCompetitionIds(caller, "judging:read")),
          isNull(rounds.deletedAt),
        );

      const list = Effect.fn("RoundsService.list")(function* (
        caller: User,
        query?: { readonly competition_id?: string } & PageParams,
      ) {
        const filters = [readable(caller)];

        if (query?.competition_id) {
          filters.push(eq(rounds.competitionId, query.competition_id));
        }

        const where = and(...filters);

        const { items, pagination } = yield* database.paginate(query, {
          count: (db) => db.select({ count: count() }).from(rounds).where(where),
          items: (db, { limit, offset }) =>
            db
              .select(columns)
              .from(rounds)
              .where(where)
              .orderBy(rounds.competitionId, rounds.id)
              .limit(limit)
              .offset(offset),
        });

        return { items: items.map(toRound), pagination };
      });

      const get = Effect.fn("RoundsService.get")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(rounds)
              .where(and(readable(caller), eq(rounds.id, id))),
          () => new RoundNotFound(),
        );

        return toRound(row);
      });

      const writable = Effect.fn("RoundsService.writable")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: rounds.id,
                competitionId: rounds.competitionId,
                organizationId: model.competitions.organizationId,
                voters: rounds.voters,
                target: rounds.target,
                splitBy: rounds.splitBy,
                opensAt: rounds.opensAt,
              })
              .from(rounds)
              .innerJoin(model.competitions, eq(model.competitions.id, rounds.competitionId))
              .where(and(readable(caller), eq(rounds.id, id))),
          () => new RoundNotFound(),
        );

        yield* authorize(caller, "judging:write", row.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new RoundNotFound())),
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

      const create = Effect.fn("RoundsService.create")(function* (caller: User, input: RoundCreate) {
        yield* authorizeCompetition(caller, "judging:write", input.competition_id);

        const topicId = input.topic_id ?? null;
        const classId = input.class_id ?? null;
        const divisionId = input.division_id ?? null;
        const sourceRoundId = input.source_round_id ?? null;
        const entryIds = input.entry_ids ? [...new Set(input.entry_ids)] : null;
        const splitBy: RoundSplitBy = input.split_by ?? "none";
        const requestedTarget: RoundTarget = input.target ?? "photo";

        const scopeError = validateScope({
          target: requestedTarget,
          splitBy,
          topicId,
          classId,
          divisionId,
          sourceRoundId,
          entryIds,
        });

        if (scopeError) {
          return yield* scopeError;
        }

        const openNow = input.open === true;
        const opensAt = openNow ? new Date() : (input.opens_at ?? null);
        const closesAt = input.closes_at ?? null;

        if (closesAt && (!opensAt || closesAt <= opensAt)) {
          return yield* new RoundWindowInvalid();
        }

        yield* verifyScopeRefs(input.competition_id, { topicId, classId, divisionId });

        const id = yield* database.transaction(
          Effect.gen(function* () {
            if (openNow && input.voters === "participants") {
              yield* lockCompetitionForShare(input.competition_id);
            }

            const resolveSourceTarget = (roundId: string, selectedEntryIds: ReadonlyArray<string>) =>
              Effect.gen(function* () {
                const source = yield* database.firstRowOrFail(
                  (db) =>
                    db
                      .select({
                        id: rounds.id,
                        target: rounds.target,
                        topicId: rounds.topicId,
                        classId: rounds.classId,
                        divisionId: rounds.divisionId,
                        entryIds: rounds.entryIds,
                        closed: sql<boolean>`coalesce(${rounds.closesAt} <= now(), false)`,
                      })
                      .from(rounds)
                      .where(
                        and(
                          eq(rounds.id, roundId),
                          eq(rounds.competitionId, input.competition_id),
                          isNull(rounds.deletedAt),
                        ),
                      ),
                  () => new RoundNotFound(),
                );

                if (!source.closed) {
                  return yield* new SourceRoundNotClosed();
                }

                if (input.target && input.target !== source.target) {
                  return yield* new RoundEntriesInvalid({ reason: "source_target_mismatch" });
                }

                const sourceScope: EntryScope = {
                  roundId: source.id,
                  competitionId: input.competition_id,
                  target: source.target,
                  topicId: source.topicId,
                  classId: source.classId,
                  divisionId: source.divisionId,
                  entryIds: source.entryIds,
                };

                const validCount = yield* countEligibleEntries({
                  ...sourceScope,
                  entryIds: source.entryIds
                    ? selectedEntryIds.filter((entryId) => source.entryIds!.includes(entryId))
                    : selectedEntryIds,
                });

                if (validCount !== selectedEntryIds.length) {
                  return yield* new RoundEntriesInvalid({ reason: "entry_not_in_source" });
                }

                return source.target;
              });

            const target: RoundTarget =
              sourceRoundId && entryIds ? yield* resolveSourceTarget(sourceRoundId, entryIds) : requestedTarget;

            if (openNow) {
              const eligibleCount = yield* countEligibleEntries({
                roundId: "00000000-0000-0000-0000-000000000000",
                competitionId: input.competition_id,
                target,
                topicId,
                classId,
                divisionId,
                entryIds,
              });

              if (eligibleCount === 0) {
                return yield* new RoundHasNoEntries();
              }
            }

            const created = yield* database.returningOne((db) =>
              db
                .insert(rounds)
                .values({
                  competitionId: input.competition_id,
                  name: input.name,
                  target,
                  splitBy,
                  ...ruleColumns(input.rules),
                  voters: input.voters,
                  topicId,
                  classId,
                  divisionId,
                  sourceRoundId,
                  entryIds,
                  opensAt: openNow ? sql`now()` : opensAt,
                  closesAt,
                })
                .returning({ id: rounds.id }),
            );

            if (openNow && input.voters === "participants") {
              yield* enrollParticipantsInRound(created.id, input.competition_id, splitBy);
            }

            return created.id;
          }),
        );

        return yield* get(caller, id);
      });

      const createBatch = Effect.fn("RoundsService.createBatch")(function* (caller: User, input: RoundBatchCreate) {
        yield* authorizeCompetition(caller, "judging:write", input.competition_id);

        const topicIds = new Set<string>();
        const classIds = new Set<string>();
        const divisionIds = new Set<string>();

        for (const item of input.rounds) {
          const target: RoundTarget = item.target ?? "photo";
          const splitBy: RoundSplitBy = item.split_by ?? "none";

          const scopeError = validateScope({
            target,
            splitBy,
            topicId: item.topic_id ?? null,
            classId: item.class_id ?? null,
            divisionId: item.division_id ?? null,
            sourceRoundId: null,
            entryIds: null,
          });

          if (scopeError) {
            return yield* scopeError;
          }

          if (item.topic_id) {
            topicIds.add(item.topic_id);
          }

          if (item.class_id) {
            classIds.add(item.class_id);
          }

          if (item.division_id) {
            divisionIds.add(item.division_id);
          }
        }

        for (const topicId of topicIds) {
          if (!(yield* hasLiveTopic(input.competition_id, topicId))) {
            return yield* new TopicNotFound();
          }
        }

        for (const classId of classIds) {
          if (!(yield* hasLiveClass(input.competition_id, classId))) {
            return yield* new ClassNotFound();
          }
        }

        for (const divisionId of divisionIds) {
          if (!(yield* hasLiveDivision(input.competition_id, divisionId))) {
            return yield* new DivisionNotFound();
          }
        }

        const insertedIds = yield* database.transaction(
          database.query((db) =>
            db
              .insert(rounds)
              .values(
                input.rounds.map((item) => ({
                  competitionId: input.competition_id,
                  name: item.name,
                  target: item.target ?? ("photo" as const),
                  splitBy: item.split_by ?? ("none" as const),
                  ...ruleColumns(item.rules),
                  voters: item.voters,
                  topicId: item.topic_id ?? null,
                  classId: item.class_id ?? null,
                  divisionId: item.division_id ?? null,
                  sourceRoundId: null,
                  entryIds: null,
                })),
              )
              .returning({ id: rounds.id }),
          ),
        );

        const rows = yield* database.query((db) =>
          db
            .select(columns)
            .from(rounds)
            .where(
              inArray(
                rounds.id,
                insertedIds.map((row) => row.id),
              ),
            )
            .orderBy(rounds.id),
        );

        return { items: rows.map(toRound) };
      });

      const update = Effect.fn("RoundsService.update")(function* (caller: User, id: string, patch: RoundUpdate) {
        const current = yield* writable(caller, id);

        const editingStructure =
          patch.target !== undefined ||
          patch.split_by !== undefined ||
          patch.rules !== undefined ||
          patch.voters !== undefined ||
          patch.topic_id !== undefined ||
          patch.class_id !== undefined ||
          patch.division_id !== undefined ||
          patch.opens_at !== undefined;

        yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({
                    target: rounds.target,
                    splitBy: rounds.splitBy,
                    voters: rounds.voters,
                    method: rounds.method,
                    maxVotes: rounds.maxVotes,
                    favorite: rounds.favorite,
                    scale: rounds.scale,
                    topicId: rounds.topicId,
                    classId: rounds.classId,
                    divisionId: rounds.divisionId,
                    sourceRoundId: rounds.sourceRoundId,
                    entryIds: rounds.entryIds,
                    opensAt: rounds.opensAt,
                    closesAt: rounds.closesAt,
                    started: sql<boolean>`coalesce(${rounds.opensAt} <= now(), false)`,
                  })
                  .from(rounds)
                  .where(and(eq(rounds.id, id), isNull(rounds.deletedAt)))
                  .for("update"),
              () => new RoundNotFound(),
            );

            if (editingStructure && locked.started) {
              return yield* new RoundStarted();
            }

            const nextTarget = patch.target ?? locked.target;
            const nextSplitBy = patch.split_by ?? locked.splitBy;
            const nextVoters = patch.voters ?? locked.voters;
            const nextRules = patch.rules ?? rulesOf(locked);
            const nextTopicId = patch.topic_id !== undefined ? patch.topic_id : locked.topicId;
            const nextClassId = patch.class_id !== undefined ? patch.class_id : locked.classId;
            const nextDivisionId = patch.division_id !== undefined ? patch.division_id : locked.divisionId;
            const nextOpensAt = patch.opens_at !== undefined ? patch.opens_at : locked.opensAt;
            const nextClosesAt = patch.closes_at !== undefined ? patch.closes_at : locked.closesAt;

            if (editingStructure) {
              const scopeError = validateScope({
                target: nextTarget,
                splitBy: nextSplitBy,
                topicId: nextTopicId,
                classId: nextClassId,
                divisionId: nextDivisionId,
                sourceRoundId: locked.sourceRoundId,
                entryIds: locked.entryIds,
              });

              if (scopeError) {
                return yield* scopeError;
              }

              yield* verifyScopeRefs(current.competitionId, {
                topicId: nextTopicId,
                classId: nextClassId,
                divisionId: nextDivisionId,
              });
            }

            if (nextClosesAt && (!nextOpensAt || nextClosesAt <= nextOpensAt)) {
              return yield* new RoundWindowInvalid();
            }

            yield* database.query((db) =>
              db
                .update(rounds)
                .set({
                  name: patch.name,
                  target: nextTarget,
                  splitBy: nextSplitBy,
                  voters: nextVoters,
                  ...ruleColumns(nextRules),
                  topicId: nextTopicId,
                  classId: nextClassId,
                  divisionId: nextDivisionId,
                  opensAt: nextOpensAt,
                  closesAt: nextClosesAt,
                  updatedAt: sql`now()`,
                })
                .where(and(eq(rounds.id, id), isNull(rounds.deletedAt))),
            );
          }),
        );

        return yield* get(caller, id);
      });

      const open = Effect.fn("RoundsService.open")(function* (caller: User, id: string, closesAt: Date | null) {
        const current = yield* writable(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            if (current.voters === "participants") {
              yield* lockCompetitionForShare(current.competitionId);
            }

            const round = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({
                    competitionId: rounds.competitionId,
                    target: rounds.target,
                    splitBy: rounds.splitBy,
                    voters: rounds.voters,
                    topicId: rounds.topicId,
                    classId: rounds.classId,
                    divisionId: rounds.divisionId,
                    entryIds: rounds.entryIds,
                    opensAt: rounds.opensAt,
                    started: sql<boolean>`coalesce(${rounds.opensAt} <= now(), false)`,
                    closesAtExpired: closesAt ? sql<boolean>`${closesAt} <= now()` : sql<boolean>`false`,
                  })
                  .from(rounds)
                  .where(and(eq(rounds.id, id), isNull(rounds.deletedAt)))
                  .for("update"),
              () => new RoundNotFound(),
            );

            if (round.closesAtExpired) {
              return yield* new RoundWindowInvalid();
            }

            if (round.started) {
              return yield* new RoundStarted();
            }

            const eligibleCount = yield* countEligibleEntries({
              roundId: id,
              competitionId: round.competitionId,
              target: round.target,
              topicId: round.topicId,
              classId: round.classId,
              divisionId: round.divisionId,
              entryIds: round.entryIds,
            });

            if (eligibleCount === 0) {
              return yield* new RoundHasNoEntries();
            }

            yield* database.query((db) =>
              db
                .update(rounds)
                .set({ opensAt: sql`now()`, closesAt, updatedAt: sql`now()` })
                .where(eq(rounds.id, id)),
            );

            if (round.voters === "participants") {
              yield* enrollParticipantsInRound(id, round.competitionId, round.splitBy);
            }
          }),
        );

        return yield* get(caller, id);
      });

      const remove = Effect.fn("RoundsService.remove")(function* (caller: User, id: string) {
        yield* writable(caller, id);

        yield* database.query((db) =>
          db
            .update(rounds)
            .set({ deletedAt: sql`now()` })
            .where(and(eq(rounds.id, id), isNull(rounds.deletedAt))),
        );
      });

      const results = Effect.fn("RoundsService.results")(function* (
        caller: User,
        id: string,
        query?: ResultsQueryParams,
      ) {
        const round = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                competitionId: rounds.competitionId,
                method: rounds.method,
                target: rounds.target,
                voters: rounds.voters,
                splitBy: rounds.splitBy,
                topicId: rounds.topicId,
                classId: rounds.classId,
                divisionId: rounds.divisionId,
                entryIds: rounds.entryIds,
                opensAt: rounds.opensAt,
              })
              .from(rounds)
              .where(and(readable(caller), eq(rounds.id, id))),
          () => new RoundNotFound(),
        );

        if (!round.opensAt && !round.entryIds) {
          return paginateSlice([], query);
        }

        const effectiveTopicId = query?.topic_id ?? round.topicId;
        const effectiveClassId = query?.class_id ?? round.classId;
        const effectiveDivisionId = query?.division_id ?? round.divisionId;

        const ballotFilters = [
          eq(ballots.roundId, id),
          isNull(ballots.revokedAt),
          or(isNull(ballots.jurorId), isNull(jurors.revokedAt)),
          or(isNull(ballots.participantId), isNull(voterParticipant.deletedAt)),
        ];

        if (round.splitBy === "topic" && query?.topic_id) {
          ballotFilters.push(eq(ballots.topicId, query.topic_id));
        }

        if (round.splitBy === "class" && query?.class_id) {
          ballotFilters.push(eq(ballots.classId, query.class_id));
        }

        if (round.splitBy === "division" && query?.division_id) {
          ballotFilters.push(eq(ballots.divisionId, query.division_id));
        }

        const scope: EntryScope = {
          roundId: id,
          competitionId: round.competitionId,
          target: round.target,
          topicId: effectiveTopicId,
          classId: effectiveClassId,
          divisionId: effectiveDivisionId,
          entryIds: round.entryIds,
        };

        const jurorVotesByEntry = new Map<
          string,
          Array<{
            readonly juror_id: string;
            readonly juror_name: string;
            readonly value: number;
            readonly favorite: boolean;
            readonly note: string | null;
          }>
        >();

        if (round.voters === "jury") {
          const isSeries = round.target === "series";

          const jurorBallotFilters = [
            eq(ballots.roundId, id),
            isNull(ballots.revokedAt),
            isNull(jurors.revokedAt),
            isSeries ? sql`${votes.participantId} is not null` : sql`${votes.submissionId} is not null`,
          ];

          if (round.splitBy === "topic" && query?.topic_id) {
            jurorBallotFilters.push(eq(ballots.topicId, query.topic_id));
          }

          if (round.splitBy === "class" && query?.class_id) {
            jurorBallotFilters.push(eq(ballots.classId, query.class_id));
          }

          if (round.splitBy === "division" && query?.division_id) {
            jurorBallotFilters.push(eq(ballots.divisionId, query.division_id));
          }

          const jurorVoteRows = yield* database.query((db) =>
            db
              .select({
                entryId: isSeries ? votes.participantId : votes.submissionId,
                jurorId: jurors.id,
                jurorName: jurors.name,
                value: votes.value,
                favorite: votes.favorite,
                note: votes.note,
              })
              .from(votes)
              .innerJoin(ballots, eq(ballots.id, votes.ballotId))
              .innerJoin(jurors, eq(jurors.id, ballots.jurorId))
              .where(and(...jurorBallotFilters)),
          );

          for (const voteRow of jurorVoteRows) {
            if (!voteRow.entryId) {
              continue;
            }

            const list = jurorVotesByEntry.get(voteRow.entryId) ?? [];

            list.push({
              juror_id: voteRow.jurorId,
              juror_name: voteRow.jurorName,
              value: voteRow.value,
              favorite: voteRow.favorite,
              note: voteRow.note,
            });

            jurorVotesByEntry.set(voteRow.entryId, list);
          }
        }

        if (round.target === "series") {
          const tally = database.builder
            .select({
              participantId: votes.participantId,
              votes: sql<number>`count(*)::int`.as("votes"),
              favorites: sql<number>`(count(*) filter (where ${votes.favorite}))::int`.as("favorites"),
              average: sql<number | null>`avg(${votes.value})::float8`.as("average"),
            })
            .from(votes)
            .innerJoin(ballots, eq(ballots.id, votes.ballotId))
            .leftJoin(jurors, eq(jurors.id, ballots.jurorId))
            .leftJoin(voterParticipant, eq(voterParticipant.id, ballots.participantId))
            .where(and(...ballotFilters, sql`${votes.participantId} is not null`))
            .groupBy(votes.participantId)
            .as("tally");

          const rows = yield* database.query((db) =>
            db
              .select({
                entry_id: model.participants.id,
                participant_id: model.participants.id,
                participant_first_name: model.participants.firstName,
                participant_last_name: model.participants.lastName,
                submission_id: sql<string | null>`null`,
                topic_id: sql<string | null>`null`,
                topic_name: sql<string | null>`null`,
                topic_position: sql<number | null>`null`,
                class_id: model.participants.classId,
                division_id: model.participants.divisionId,
                photo_count: sql<number>`(
                  select count(*)::int
                  from ${model.submissions}
                  inner join ${model.topics} on ${model.topics.id} = ${model.submissions.topicId}
                  where ${model.submissions.participantId} = ${model.participants.id}
                    and ${model.topics.deletedAt} is null
                )`.as("photo_count"),
                votes: sql<number>`coalesce(${tally.votes}, 0)`,
                favorites: sql<number>`coalesce(${tally.favorites}, 0)`,
                average: tally.average,
              })
              .from(model.participants)
              .leftJoin(tally, eq(tally.participantId, model.participants.id))
              .where(and(...seriesEntryFilters(db, scope)))
              .orderBy(...seriesEntryOrder(id)),
          );

          const numbered = rows.map((row, index) => ({
            ...row,
            number: index + 1,
            juror_votes: jurorVotesByEntry.get(row.entry_id) ?? [],
          }));

          return paginateSlice(rank(round.method, numbered), query);
        }

        const tally = database.builder
          .select({
            submissionId: votes.submissionId,
            votes: sql<number>`count(*)::int`.as("votes"),
            favorites: sql<number>`(count(*) filter (where ${votes.favorite}))::int`.as("favorites"),
            average: sql<number | null>`avg(${votes.value})::float8`.as("average"),
          })
          .from(votes)
          .innerJoin(ballots, eq(ballots.id, votes.ballotId))
          .leftJoin(jurors, eq(jurors.id, ballots.jurorId))
          .leftJoin(voterParticipant, eq(voterParticipant.id, ballots.participantId))
          .where(and(...ballotFilters, sql`${votes.submissionId} is not null`))
          .groupBy(votes.submissionId)
          .as("tally");

        const rows = yield* database.query((db) =>
          db
            .select({
              entry_id: model.submissions.id,
              participant_id: model.participants.id,
              participant_first_name: model.participants.firstName,
              participant_last_name: model.participants.lastName,
              submission_id: model.submissions.id,
              topic_id: model.topics.id,
              topic_name: model.topics.name,
              topic_position: model.topics.position,
              class_id: model.participants.classId,
              division_id: model.participants.divisionId,
              photo_count: sql<number>`1`,
              votes: sql<number>`coalesce(${tally.votes}, 0)`,
              favorites: sql<number>`coalesce(${tally.favorites}, 0)`,
              average: tally.average,
            })
            .from(model.submissions)
            .innerJoin(model.participants, eq(model.participants.id, model.submissions.participantId))
            .innerJoin(model.topics, eq(model.topics.id, model.submissions.topicId))
            .leftJoin(tally, eq(tally.submissionId, model.submissions.id))
            .where(and(...photoEntryFilters(scope)))
            .orderBy(...photoEntryOrder(id)),
        );

        const numbered = rows.map((row, index) => ({
          ...row,
          number: index + 1,
          juror_votes: jurorVotesByEntry.get(row.entry_id) ?? [],
        }));

        return paginateSlice(rank(round.method, numbered), query);
      });

      return RoundsService.of({ list, get, writable, create, createBatch, update, open, remove, results });
    }),
  );
}
