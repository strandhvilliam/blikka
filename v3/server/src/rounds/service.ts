import { and, count, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";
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
import { RoundEnrollment } from "./RoundEnrollment.ts";
import { rank } from "./rank.ts";
import {
  type Result,
  type Round,
  type RoundCreate,
  RoundEntriesInvalid,
  RoundHasNoEntries,
  RoundNotFound,
  type RoundRules,
  RoundStarted,
  type RoundUpdate,
  RoundWindowInvalid,
  SourceRoundNotClosed,
} from "./schemas.ts";

const { judgingRounds: rounds, judgingEntries: entries, judgingVoters: voters, judgingVotes: votes } = model;

type Row = {
  id: string;
  competitionId: string;
  name: string;
  method: "pick" | "rating";
  maxVotes: number | null;
  favorite: boolean;
  scale: number | null;
  voters: "jury" | "participants";
  topicId: string | null;
  classId: string | null;
  divisionId: string | null;
  sourceRoundId: string | null;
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
  rules: rulesOf(row),
  voters: row.voters,
  topic_id: row.topicId,
  class_id: row.classId,
  division_id: row.divisionId,
  source_round_id: row.sourceRoundId,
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
  opensAt: Date | null;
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
      | TopicNotFound
      | SourceRoundNotClosed
    >;
    readonly update: (
      caller: User,
      id: string,
      patch: RoundUpdate,
    ) => Effect.Effect<Round, PermissionDenied | RoundNotFound | RoundWindowInvalid>;
    readonly open: (
      caller: User,
      id: string,
      closesAt: Date | null,
    ) => Effect.Effect<Round, PermissionDenied | RoundNotFound | RoundWindowInvalid | RoundStarted | RoundHasNoEntries>;
    readonly remove: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | RoundNotFound>;
    readonly results: (caller: User, id: string, page?: PageParams) => Effect.Effect<Paginated<Result>, RoundNotFound>;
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

      const columns = {
        id: rounds.id,
        competitionId: rounds.competitionId,
        name: rounds.name,
        method: rounds.method,
        maxVotes: rounds.maxVotes,
        favorite: rounds.favorite,
        scale: rounds.scale,
        voters: rounds.voters,
        topicId: rounds.topicId,
        classId: rounds.classId,
        divisionId: rounds.divisionId,
        sourceRoundId: rounds.sourceRoundId,
        opensAt: rounds.opensAt,
        closesAt: rounds.closesAt,
        createdAt: rounds.createdAt,
        updatedAt: rounds.updatedAt,
        entries: database.builder.$count(entries, eq(entries.roundId, rounds.id)),
        voted: database.builder.$count(
          voters,
          and(
            eq(voters.roundId, rounds.id),
            isNull(voters.revokedAt),
            exists(
              database.builder
                .select({ one: sql`1` })
                .from(votes)
                .where(eq(votes.voterId, voters.id)),
            ),
            or(
              isNull(voters.participantId),
              exists(
                database.builder
                  .select({ one: sql`1` })
                  .from(model.participants)
                  .where(and(eq(model.participants.id, voters.participantId), isNull(model.participants.deletedAt))),
              ),
            ),
          ),
        ),
      };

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

      const create = Effect.fn("RoundsService.create")(function* (caller: User, input: RoundCreate) {
        yield* authorizeCompetition(caller, "judging:write", input.competition_id);

        const topicId = input.topic_id ?? null;
        const classId = input.class_id ?? null;
        const divisionId = input.division_id ?? null;
        const sourceRoundId = input.source_round_id ?? null;
        const submissionIds = input.submission_ids ?? [];

        if ((sourceRoundId === null) !== (submissionIds.length === 0)) {
          return yield* new RoundEntriesInvalid({ reason: "source_and_submissions_mismatch" });
        }

        if (sourceRoundId && (topicId || classId || divisionId)) {
          return yield* new RoundEntriesInvalid({ reason: "source_with_filters" });
        }

        if (topicId && !(yield* hasLiveTopic(input.competition_id, topicId))) {
          return yield* new TopicNotFound();
        }

        if (classId && !(yield* hasLiveClass(input.competition_id, classId))) {
          return yield* new ClassNotFound();
        }

        if (divisionId && !(yield* hasLiveDivision(input.competition_id, divisionId))) {
          return yield* new DivisionNotFound();
        }

        const id = yield* database.transaction(
          Effect.gen(function* () {
            if (sourceRoundId) {
              const source = yield* database.firstRowOrFail(
                (db) =>
                  db
                    .select({ closed: sql<boolean>`coalesce(${rounds.closesAt} <= now(), false)` })
                    .from(rounds)
                    .where(
                      and(
                        eq(rounds.id, sourceRoundId),
                        eq(rounds.competitionId, input.competition_id),
                        isNull(rounds.deletedAt),
                      ),
                    ),
                () => new RoundNotFound(),
              );

              if (!source.closed) {
                return yield* new SourceRoundNotClosed();
              }

              const unique = [...new Set(submissionIds)];

              const inSource = yield* database.firstRowOrFail(
                (db) =>
                  db
                    .select({ n: count() })
                    .from(entries)
                    .where(and(eq(entries.roundId, sourceRoundId), inArray(entries.submissionId, unique))),
                () => new RoundEntriesInvalid({ reason: "submission_not_in_source" }),
              );

              if (inSource.n !== unique.length) {
                return yield* new RoundEntriesInvalid({ reason: "submission_not_in_source" });
              }
            }

            const created = yield* database.returningOne((db) =>
              db
                .insert(rounds)
                .values({
                  competitionId: input.competition_id,
                  name: input.name,
                  ...ruleColumns(input.rules),
                  voters: input.voters,
                  topicId,
                  classId,
                  divisionId,
                  sourceRoundId,
                })
                .returning({ id: rounds.id }),
            );

            if (submissionIds.length > 0) {
              const unique = [...new Set(submissionIds)];

              yield* database.query((db) =>
                db
                  .insert(entries)
                  .values(
                    unique.map((submissionId, index) => ({ roundId: created.id, submissionId, number: index + 1 })),
                  ),
              );
            }

            return created.id;
          }),
        );

        return yield* get(caller, id);
      });

      const update = Effect.fn("RoundsService.update")(function* (caller: User, id: string, patch: RoundUpdate) {
        yield* writable(caller, id);
        const closesAt = patch.closes_at;

        yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({ opensAt: rounds.opensAt })
                  .from(rounds)
                  .where(and(eq(rounds.id, id), isNull(rounds.deletedAt)))
                  .for("update"),
              () => new RoundNotFound(),
            );

            if (closesAt && (!locked.opensAt || closesAt <= locked.opensAt)) {
              return yield* new RoundWindowInvalid();
            }

            yield* database.query((db) =>
              db
                .update(rounds)
                .set({ name: patch.name, closesAt })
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
            // Lock competition before the round so opening serializes with concurrent registrations.
            if (current.voters === "participants") {
              yield* lockCompetitionForShare(current.competitionId);
            }

            const round = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({
                    competitionId: rounds.competitionId,
                    voters: rounds.voters,
                    topicId: rounds.topicId,
                    classId: rounds.classId,
                    divisionId: rounds.divisionId,
                    sourceRoundId: rounds.sourceRoundId,
                    opensAt: rounds.opensAt,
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

            if (round.opensAt) {
              return yield* new RoundStarted();
            }

            if (!round.sourceRoundId) {
              const pool = [
                eq(model.participants.competitionId, round.competitionId),
                isNull(model.participants.deletedAt),
                isNull(model.topics.deletedAt),
              ];

              if (round.topicId) {
                pool.push(eq(model.submissions.topicId, round.topicId));
              }

              if (round.classId) {
                pool.push(eq(model.participants.classId, round.classId));
              }

              if (round.divisionId) {
                pool.push(eq(model.participants.divisionId, round.divisionId));
              }

              yield* database.query((db) =>
                db
                  .insert(entries)
                  .select(
                    db
                      .select({
                        roundId: sql<string>`${id}::uuid`.as("round_id"),
                        submissionId: model.submissions.id,
                        number:
                          sql<number>`row_number() over (order by ${model.topics.position}, gen_random_uuid())::int`.as(
                            "number",
                          ),
                      })
                      .from(model.submissions)
                      .innerJoin(model.participants, eq(model.participants.id, model.submissions.participantId))
                      .innerJoin(model.topics, eq(model.topics.id, model.submissions.topicId))
                      .where(and(...pool)),
                  )
                  .onConflictDoNothing(),
              );
            }

            const pooled = yield* database.firstRowOrFail(
              (db) => db.select({ n: count() }).from(entries).where(eq(entries.roundId, id)),
              () => new RoundHasNoEntries(),
            );

            if (pooled.n === 0) {
              return yield* new RoundHasNoEntries();
            }

            yield* database.query((db) =>
              db
                .update(rounds)
                .set({ opensAt: sql`now()`, closesAt })
                .where(eq(rounds.id, id)),
            );

            if (round.voters === "participants") {
              yield* enrollParticipantsInRound(id, round.competitionId);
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

      const results = Effect.fn("RoundsService.results")(function* (caller: User, id: string, page?: PageParams) {
        const round = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ method: rounds.method })
              .from(rounds)
              .where(and(readable(caller), eq(rounds.id, id))),
          () => new RoundNotFound(),
        );

        const tally = database.builder
          .select({
            submissionId: votes.submissionId,
            votes: sql<number>`count(*)::int`.as("votes"),
            favorites: sql<number>`(count(*) filter (where ${votes.favorite}))::int`.as("favorites"),
            average: sql<number | null>`avg(${votes.value})::float8`.as("average"),
          })
          .from(votes)
          .innerJoin(voters, eq(voters.id, votes.voterId))
          .leftJoin(voterParticipant, eq(voterParticipant.id, voters.participantId))
          .where(
            and(
              eq(votes.roundId, id),
              isNull(voters.revokedAt),
              or(isNull(voters.participantId), isNull(voterParticipant.deletedAt)),
            ),
          )
          .groupBy(votes.submissionId)
          .as("tally");

        const rows = yield* database.query((db) =>
          db
            .select({
              submission_id: entries.submissionId,
              number: entries.number,
              participant_id: model.participants.id,
              participant_first_name: model.participants.firstName,
              participant_last_name: model.participants.lastName,
              topic_id: model.topics.id,
              topic_name: model.topics.name,
              topic_position: model.topics.position,
              votes: sql<number>`coalesce(${tally.votes}, 0)`,
              favorites: sql<number>`coalesce(${tally.favorites}, 0)`,
              average: tally.average,
            })
            .from(entries)
            .innerJoin(model.submissions, eq(model.submissions.id, entries.submissionId))
            .innerJoin(model.participants, eq(model.participants.id, model.submissions.participantId))
            .innerJoin(model.topics, eq(model.topics.id, model.submissions.topicId))
            .leftJoin(tally, eq(tally.submissionId, entries.submissionId))
            .where(and(eq(entries.roundId, id), isNull(model.participants.deletedAt)))
            .orderBy(entries.number),
        );

        return paginateSlice(rank(round.method, rows), page);
      });

      return RoundsService.of({ list, get, writable, create, update, open, remove, results });
    }),
  );
}
