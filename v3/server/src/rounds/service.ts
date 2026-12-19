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
import {
  type Result,
  type Round,
  type RoundBatchCreate,
  type RoundBatchResult,
  type RoundCreate,
  RoundEntriesInvalid,
  RoundHasNoEntries,
  RoundNotFound,
  type RoundRanking,
  type RoundSplitBy,
  RoundStarted,
  type RoundTarget,
  type RoundUpdate,
  RoundWindowInvalid,
} from "./schemas.ts";

const { ballots, jurors, rounds, votes } = model;

type Row = {
  id: string;
  competitionId: string;
  target: RoundTarget;
  splitBy: RoundSplitBy;
  voters: "jury" | "participants";
  shortlistSize: number;
  ranking: RoundRanking;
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

const toRound = (row: Row): Round => ({
  id: row.id,
  competition_id: row.competitionId,
  target: row.target,
  split_by: row.splitBy,
  voters: row.voters,
  shortlist_size: row.shortlistSize,
  ranking: row.ranking,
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

const validateRoundConfig = (opts: {
  readonly target: RoundTarget;
  readonly splitBy: RoundSplitBy;
  readonly shortlistSize: number;
  readonly ranking: RoundRanking;
  readonly topicId: string | null;
  readonly classId: string | null;
  readonly divisionId: string | null;
  readonly sourceRoundId: string | null;
  readonly entryIds: ReadonlyArray<string> | null;
}): RoundEntriesInvalid | null => {
  if (opts.shortlistSize === 1 && opts.ranking !== "none") {
    return new RoundEntriesInvalid({ reason: "ranking_requires_multiple_picks" });
  }

  const hasEntries = (opts.entryIds?.length ?? 0) > 0;

  if ((opts.sourceRoundId === null) !== !hasEntries) {
    return new RoundEntriesInvalid({ reason: "source_and_entries_mismatch" });
  }

  const sliceRefCount = (opts.topicId ? 1 : 0) + (opts.classId ? 1 : 0) + (opts.divisionId ? 1 : 0);

  if (opts.sourceRoundId) {
    if (opts.splitBy !== "none") {
      return new RoundEntriesInvalid({ reason: "source_with_split" });
    }

    if (sliceRefCount > 1) {
      return new RoundEntriesInvalid({ reason: "multiple_slice_refs" });
    }
  } else if (sliceRefCount > 0) {
    return new RoundEntriesInvalid({ reason: "filters_without_source" });
  }

  if (opts.target === "series" && (opts.splitBy === "topic" || opts.topicId)) {
    return new RoundEntriesInvalid({ reason: "series_with_topic" });
  }

  return null;
};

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
    >;
    readonly createBatch: (
      caller: User,
      input: RoundBatchCreate,
    ) => Effect.Effect<RoundBatchResult, PermissionDenied | CompetitionNotFound | RoundEntriesInvalid>;
    readonly update: (
      caller: User,
      id: string,
      patch: RoundUpdate,
    ) => Effect.Effect<
      Round,
      PermissionDenied | RoundNotFound | RoundStarted | RoundWindowInvalid | RoundEntriesInvalid | RoundHasNoEntries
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
        target: rounds.target,
        splitBy: rounds.splitBy,
        voters: rounds.voters,
        shortlistSize: rounds.shortlistSize,
        ranking: rounds.ranking,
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
              .orderBy(rounds.competitionId, rounds.createdAt, rounds.id)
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

      const verifySliceRefs = Effect.fn("RoundsService.verifySliceRefs")(function* (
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
        const ranking: RoundRanking = input.ranking ?? "none";

        const configError = validateRoundConfig({
          target: requestedTarget,
          splitBy,
          shortlistSize: input.shortlist_size,
          ranking,
          topicId,
          classId,
          divisionId,
          sourceRoundId,
          entryIds,
        });

        if (configError) {
          return yield* configError;
        }

        const openNow = input.open === true;
        const opensAt = openNow ? new Date() : (input.opens_at ?? null);
        const closesAt = input.closes_at ?? null;
        const enrollOnCreate = input.voters === "participants" && (openNow || opensAt !== null);

        if (closesAt && (!opensAt || closesAt <= opensAt)) {
          return yield* new RoundWindowInvalid();
        }

        yield* verifySliceRefs(input.competition_id, { topicId, classId, divisionId });

        const id = yield* database.transaction(
          Effect.gen(function* () {
            if (enrollOnCreate) {
              yield* lockCompetitionForShare(input.competition_id);
            }

            if (openNow && closesAt) {
              const expired = yield* database.firstRow((db) =>
                db
                  .select({ expired: sql<boolean>`${closesAt} <= now()` })
                  .from(model.competitions)
                  .where(eq(model.competitions.id, input.competition_id)),
              );

              if (expired?.expired) {
                return yield* new RoundWindowInvalid();
              }
            }

            const resolved = yield* sourceRoundId && entryIds
              ? Effect.gen(function* () {
                  const source = yield* database.firstRowOrFail(
                    (db) =>
                      db
                        .select({
                          id: rounds.id,
                          target: rounds.target,
                          splitBy: rounds.splitBy,
                          topicId: rounds.topicId,
                          classId: rounds.classId,
                          divisionId: rounds.divisionId,
                          entryIds: rounds.entryIds,
                          isOpen: sql<boolean>`coalesce(${rounds.opensAt} <= now() and (${rounds.closesAt} is null or ${rounds.closesAt} > now()), false)`,
                        })
                        .from(rounds)
                        .where(
                          and(
                            eq(rounds.id, sourceRoundId),
                            eq(rounds.competitionId, input.competition_id),
                            isNull(rounds.deletedAt),
                          ),
                        )
                        .for("update"),
                    () => new RoundNotFound(),
                  );

                  if (input.target && input.target !== source.target) {
                    return yield* new RoundEntriesInvalid({ reason: "source_target_mismatch" });
                  }

                  const target: RoundTarget = source.target;
                  const nextTopicId = topicId ?? source.topicId;
                  const nextClassId = classId ?? source.classId;
                  const nextDivisionId = divisionId ?? source.divisionId;

                  if ((nextTopicId ? 1 : 0) + (nextClassId ? 1 : 0) + (nextDivisionId ? 1 : 0) > 1) {
                    return yield* new RoundEntriesInvalid({ reason: "multiple_slice_refs" });
                  }

                  if (target === "series" && nextTopicId) {
                    return yield* new RoundEntriesInvalid({ reason: "series_with_topic" });
                  }

                  const sourceScope: EntryScope = {
                    competitionId: input.competition_id,
                    target: source.target,
                    topicId: nextTopicId,
                    classId: nextClassId,
                    divisionId: nextDivisionId,
                    entryIds: source.entryIds
                      ? entryIds.filter((entryId) => source.entryIds!.includes(entryId))
                      : entryIds,
                  };

                  const validCount = yield* countEligibleEntries(sourceScope);

                  if (validCount !== entryIds.length) {
                    return yield* new RoundEntriesInvalid({ reason: "entry_not_in_source" });
                  }

                  // Close whole-round sources automatically when starting a follow-up round.
                  // Split rounds stay open so other topics, classes, or divisions can keep judging.
                  if (source.splitBy === "none" && source.isOpen) {
                    yield* database.query((db) =>
                      db
                        .update(rounds)
                        .set({
                          opensAt: sql`least(${rounds.opensAt}, now() - interval '1 millisecond')`,
                          closesAt: sql`now()`,
                          updatedAt: sql`now()`,
                        })
                        .where(eq(rounds.id, source.id)),
                    );
                  }

                  return {
                    target,
                    topicId: nextTopicId,
                    classId: nextClassId,
                    divisionId: nextDivisionId,
                  };
                })
              : Effect.succeed({
                  target: requestedTarget,
                  topicId,
                  classId,
                  divisionId,
                });

            const {
              target: resolvedTarget,
              topicId: resolvedTopicId,
              classId: resolvedClassId,
              divisionId: resolvedDivisionId,
            } = resolved;

            if (openNow || (opensAt !== null && opensAt <= new Date())) {
              const eligibleCount = yield* countEligibleEntries({
                competitionId: input.competition_id,
                target: resolvedTarget,
                topicId: resolvedTopicId,
                classId: resolvedClassId,
                divisionId: resolvedDivisionId,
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
                  target: resolvedTarget,
                  splitBy,
                  voters: input.voters,
                  shortlistSize: input.shortlist_size,
                  ranking,
                  topicId: resolvedTopicId,
                  classId: resolvedClassId,
                  divisionId: resolvedDivisionId,
                  sourceRoundId,
                  entryIds,
                  opensAt: openNow ? sql`now()` : opensAt,
                  closesAt,
                })
                .returning({ id: rounds.id }),
            );

            if (enrollOnCreate) {
              yield* enrollParticipantsInRound(created.id, input.competition_id, splitBy);
            }

            return created.id;
          }),
        );

        return yield* get(caller, id);
      });

      const createBatch = Effect.fn("RoundsService.createBatch")(function* (caller: User, input: RoundBatchCreate) {
        yield* authorizeCompetition(caller, "judging:write", input.competition_id);

        for (const item of input.rounds) {
          const target: RoundTarget = item.target ?? "photo";
          const splitBy: RoundSplitBy = item.split_by ?? "none";
          const ranking: RoundRanking = item.ranking ?? "none";

          const configError = validateRoundConfig({
            target,
            splitBy,
            shortlistSize: item.shortlist_size,
            ranking,
            topicId: null,
            classId: null,
            divisionId: null,
            sourceRoundId: null,
            entryIds: null,
          });

          if (configError) {
            return yield* configError;
          }
        }

        const insertedIds = yield* database.transaction(
          database.query((db) =>
            db
              .insert(rounds)
              .values(
                input.rounds.map((item) => ({
                  competitionId: input.competition_id,
                  target: item.target ?? ("photo" as const),
                  splitBy: item.split_by ?? ("none" as const),
                  voters: item.voters,
                  shortlistSize: item.shortlist_size,
                  ranking: item.ranking ?? ("none" as const),
                  topicId: null,
                  classId: null,
                  divisionId: null,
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
            .orderBy(rounds.createdAt, rounds.id),
        );

        return { items: rows.map(toRound) };
      });

      const update = Effect.fn("RoundsService.update")(function* (caller: User, id: string, patch: RoundUpdate) {
        const current = yield* writable(caller, id);

        const editingStructure =
          patch.target !== undefined ||
          patch.split_by !== undefined ||
          patch.voters !== undefined ||
          patch.shortlist_size !== undefined ||
          patch.ranking !== undefined ||
          patch.opens_at !== undefined;

        const mayEnrollParticipants =
          patch.voters === "participants" ||
          (current.voters === "participants" &&
            (patch.opens_at !== undefined || patch.split_by !== undefined || patch.target !== undefined));

        yield* database.transaction(
          Effect.gen(function* () {
            if (mayEnrollParticipants) {
              yield* lockCompetitionForShare(current.competitionId);
            }

            const locked = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({
                    competitionId: rounds.competitionId,
                    target: rounds.target,
                    splitBy: rounds.splitBy,
                    voters: rounds.voters,
                    shortlistSize: rounds.shortlistSize,
                    ranking: rounds.ranking,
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

            if (locked.sourceRoundId !== null && patch.target !== undefined && patch.target !== locked.target) {
              return yield* new RoundEntriesInvalid({ reason: "source_target_mismatch" });
            }

            const nextTarget = patch.target ?? locked.target;
            const nextSplitBy = patch.split_by ?? locked.splitBy;
            const nextVoters = patch.voters ?? locked.voters;
            const nextShortlistSize = patch.shortlist_size ?? locked.shortlistSize;

            const nextRanking: RoundRanking =
              patch.ranking !== undefined ? patch.ranking : nextShortlistSize === 1 ? "none" : locked.ranking;

            const nextOpensAt = patch.opens_at !== undefined ? patch.opens_at : locked.opensAt;
            const nextClosesAt = patch.closes_at !== undefined ? patch.closes_at : locked.closesAt;

            if (editingStructure) {
              const configError = validateRoundConfig({
                target: nextTarget,
                splitBy: nextSplitBy,
                shortlistSize: nextShortlistSize,
                ranking: nextRanking,
                topicId: locked.topicId,
                classId: locked.classId,
                divisionId: locked.divisionId,
                sourceRoundId: locked.sourceRoundId,
                entryIds: locked.entryIds,
              });

              if (configError) {
                return yield* configError;
              }
            }

            if (nextClosesAt && (!nextOpensAt || nextClosesAt <= nextOpensAt)) {
              return yield* new RoundWindowInvalid();
            }

            if (nextOpensAt !== null && !locked.started && nextOpensAt <= new Date()) {
              const eligibleCount = yield* countEligibleEntries({
                competitionId: locked.competitionId,
                target: nextTarget,
                topicId: locked.topicId,
                classId: locked.classId,
                divisionId: locked.divisionId,
                entryIds: locked.entryIds,
              });

              if (eligibleCount === 0) {
                return yield* new RoundHasNoEntries();
              }
            }

            const ballotsInvalidated =
              nextVoters !== locked.voters || nextSplitBy !== locked.splitBy || nextTarget !== locked.target;

            if (ballotsInvalidated) {
              yield* database.query((db) =>
                db
                  .update(ballots)
                  .set({ revokedAt: sql`now()` })
                  .where(and(eq(ballots.roundId, id), isNull(ballots.revokedAt))),
              );
            }

            yield* database.query((db) =>
              db
                .update(rounds)
                .set({
                  target: nextTarget,
                  splitBy: nextSplitBy,
                  voters: nextVoters,
                  shortlistSize: nextShortlistSize,
                  ranking: nextRanking,
                  opensAt: nextOpensAt,
                  closesAt: nextClosesAt,
                  updatedAt: sql`now()`,
                })
                .where(and(eq(rounds.id, id), isNull(rounds.deletedAt))),
            );

            if (
              nextVoters === "participants" &&
              nextOpensAt !== null &&
              (locked.opensAt === null || ballotsInvalidated)
            ) {
              yield* enrollParticipantsInRound(id, locked.competitionId, nextSplitBy);
            }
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
            readonly rank: number | null;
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
                rank: votes.rank,
                note: votes.note,
              })
              .from(votes)
              .innerJoin(ballots, eq(ballots.id, votes.ballotId))
              .innerJoin(jurors, eq(jurors.id, ballots.jurorId))
              .where(and(...jurorBallotFilters))
              .orderBy(sql`${votes.rank} asc nulls last`, jurors.name),
          );

          for (const voteRow of jurorVoteRows) {
            if (!voteRow.entryId) {
              continue;
            }

            const listForEntry = jurorVotesByEntry.get(voteRow.entryId) ?? [];

            listForEntry.push({
              juror_id: voteRow.jurorId,
              juror_name: voteRow.jurorName,
              rank: voteRow.rank,
              note: voteRow.note,
            });

            jurorVotesByEntry.set(voteRow.entryId, listForEntry);
          }
        }

        if (round.target === "series") {
          const tally = database.builder
            .select({
              participantId: votes.participantId,
              picks: sql<number>`count(*)::int`.as("picks"),
              topPicks: sql<number>`(count(*) filter (where ${votes.rank} = 1))::int`.as("top_picks"),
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
                picks: sql<number>`coalesce(${tally.picks}, 0)`,
                top_picks: sql<number>`coalesce(${tally.topPicks}, 0)`,
              })
              .from(model.participants)
              .leftJoin(tally, eq(tally.participantId, model.participants.id))
              .where(and(...seriesEntryFilters(db, scope)))
              .orderBy(...seriesEntryOrder(id)),
          );

          const items: Array<Result> = rows.map((row, index) => ({
            ...row,
            number: index + 1,
            juror_votes: jurorVotesByEntry.get(row.entry_id) ?? [],
          }));

          return paginateSlice(sortResults(items), query);
        }

        const tally = database.builder
          .select({
            submissionId: votes.submissionId,
            picks: sql<number>`count(*)::int`.as("picks"),
            topPicks: sql<number>`(count(*) filter (where ${votes.rank} = 1))::int`.as("top_picks"),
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
              picks: sql<number>`coalesce(${tally.picks}, 0)`,
              top_picks: sql<number>`coalesce(${tally.topPicks}, 0)`,
            })
            .from(model.submissions)
            .innerJoin(model.participants, eq(model.participants.id, model.submissions.participantId))
            .innerJoin(model.topics, eq(model.topics.id, model.submissions.topicId))
            .leftJoin(tally, eq(tally.submissionId, model.submissions.id))
            .where(and(...photoEntryFilters(scope)))
            .orderBy(...photoEntryOrder(id)),
        );

        const items: Array<Result> = rows.map((row, index) => ({
          ...row,
          number: index + 1,
          juror_votes: jurorVotesByEntry.get(row.entry_id) ?? [],
        }));

        return paginateSlice(sortResults(items), query);
      });

      return RoundsService.of({ list, get, writable, create, createBatch, update, open, remove, results });
    }),
  );
}
