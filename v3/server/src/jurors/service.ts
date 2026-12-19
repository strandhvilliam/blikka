import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { JUROR_TOKEN_PREFIX } from "../auth/BallotSession.ts";
import { hashToken, newToken } from "../auth/tokens.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import type { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { DivisionNotFound } from "../divisions/schemas.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { RoundNotFound } from "../rounds/schemas.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  InvalidJurorAssignment,
  type Juror,
  type JurorAssignment,
  type JurorBallot,
  JurorAlreadyInvited,
  type JurorCreate,
  JurorNotFound,
  type JurorUpdate,
  type JurorVoteEntry,
  type JurorVoteList,
  type JurorWithToken,
  NotJuryRound,
} from "./schemas.ts";

const { ballots, jurors, participants, rounds, submissions, votes } = model;
const submissionParticipant = alias(participants, "submission_participant");
const seriesParticipant = alias(participants, "series_participant");

type NormalizedAssignment = {
  readonly roundId: string;
  readonly topicId: string | null;
  readonly classId: string | null;
  readonly divisionId: string | null;
};

const assignmentKey = (a: NormalizedAssignment) =>
  `${a.roundId}:${a.topicId ?? ""}:${a.classId ?? ""}:${a.divisionId ?? ""}`;

export class JurorsService extends Context.Service<
  JurorsService,
  {
    readonly list: (
      caller: User,
      query?: { readonly competition_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Juror>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Juror, JurorNotFound>;
    readonly votes: (caller: User, id: string) => Effect.Effect<JurorVoteList, JurorNotFound>;
    readonly invite: (
      caller: User,
      input: JurorCreate,
    ) => Effect.Effect<
      JurorWithToken,
      | CompetitionNotFound
      | PermissionDenied
      | RoundNotFound
      | NotJuryRound
      | InvalidJurorAssignment
      | TopicNotFound
      | ClassNotFound
      | DivisionNotFound
      | JurorAlreadyInvited
    >;
    readonly update: (
      caller: User,
      id: string,
      patch: JurorUpdate,
    ) => Effect.Effect<
      Juror,
      | JurorNotFound
      | PermissionDenied
      | RoundNotFound
      | NotJuryRound
      | InvalidJurorAssignment
      | TopicNotFound
      | ClassNotFound
      | DivisionNotFound
    >;
    readonly renewToken: (caller: User, id: string) => Effect.Effect<JurorWithToken, PermissionDenied | JurorNotFound>;
    readonly revoke: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | JurorNotFound>;
  }
>()("blikka/jurors/JurorsService") {
  static readonly layer = Layer.effect(
    JurorsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const { authorize, authorizeCompetition, selectAccessibleCompetitionIds } = yield* PermissionsService;
      const { hasLiveClass, hasLiveDivision } = yield* CompetitionRepo;
      const { hasLiveTopic } = yield* TopicRepo;

      const readable = (caller: User) =>
        and(
          inArray(jurors.competitionId, selectAccessibleCompetitionIds(caller, "judging:read")),
          isNull(jurors.revokedAt),
        );

      const loadBallots = Effect.fn("JurorsService.loadBallots")(function* (jurorIds: ReadonlyArray<string>) {
        if (jurorIds.length === 0) {
          return new Map<string, Array<JurorBallot>>();
        }

        const rows = yield* database.query((db) =>
          db
            .select({
              id: ballots.id,
              jurorId: ballots.jurorId,
              round_id: ballots.roundId,
              round_name: rounds.name,
              target: rounds.target,
              topic_id: ballots.topicId,
              class_id: ballots.classId,
              division_id: ballots.divisionId,
              votes: database.builder.$count(votes, eq(votes.ballotId, ballots.id)),
              submitted_at: ballots.submittedAt,
              created_at: ballots.createdAt,
            })
            .from(ballots)
            .innerJoin(rounds, eq(rounds.id, ballots.roundId))
            .where(and(inArray(ballots.jurorId, [...jurorIds]), isNull(ballots.revokedAt), isNull(rounds.deletedAt)))
            .orderBy(rounds.id, ballots.createdAt, ballots.id),
        );

        const byJuror = new Map<string, Array<JurorBallot>>();

        for (const row of rows) {
          if (!row.jurorId) {
            continue;
          }

          const item: JurorBallot = {
            id: row.id,
            round_id: row.round_id,
            round_name: row.round_name,
            target: row.target,
            topic_id: row.topic_id,
            class_id: row.class_id,
            division_id: row.division_id,
            votes: row.votes,
            submitted_at: row.submitted_at,
            created_at: row.created_at,
          };

          const existing = byJuror.get(row.jurorId);

          if (existing) {
            existing.push(item);
          } else {
            byJuror.set(row.jurorId, [item]);
          }
        }

        return byJuror;
      });

      const list = Effect.fn("JurorsService.list")(function* (
        caller: User,
        query?: { readonly competition_id?: string } & PageParams,
      ) {
        const filters = [readable(caller)];

        if (query?.competition_id) {
          filters.push(eq(jurors.competitionId, query.competition_id));
        }

        const where = and(...filters);

        const { items, pagination } = yield* database.paginate(query, {
          count: (db) => db.select({ count: count() }).from(jurors).where(where),
          items: (db, { limit, offset }) =>
            db
              .select({
                id: jurors.id,
                competition_id: jurors.competitionId,
                name: jurors.name,
                email: jurors.email,
                note: jurors.note,
                expires_at: jurors.expiresAt,
                created_at: jurors.createdAt,
                updated_at: jurors.updatedAt,
              })
              .from(jurors)
              .where(where)
              .orderBy(jurors.createdAt, jurors.id)
              .limit(limit)
              .offset(offset),
        });

        const ballotsByJuror = yield* loadBallots(items.map((item) => item.id));

        return {
          items: items.map((item) => ({
            ...item,
            ballots: ballotsByJuror.get(item.id) ?? [],
          })),
          pagination,
        };
      });

      const get = Effect.fn("JurorsService.get")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: jurors.id,
                competition_id: jurors.competitionId,
                name: jurors.name,
                email: jurors.email,
                note: jurors.note,
                expires_at: jurors.expiresAt,
                created_at: jurors.createdAt,
                updated_at: jurors.updatedAt,
              })
              .from(jurors)
              .where(and(readable(caller), eq(jurors.id, id))),
          () => new JurorNotFound(),
        );

        const ballotsByJuror = yield* loadBallots([row.id]);

        return {
          ...row,
          ballots: ballotsByJuror.get(row.id) ?? [],
        };
      });

      const writableJuror = Effect.fn("JurorsService.writableJuror")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: jurors.id,
                competitionId: jurors.competitionId,
                organizationId: model.competitions.organizationId,
              })
              .from(jurors)
              .innerJoin(model.competitions, eq(model.competitions.id, jurors.competitionId))
              .where(and(readable(caller), eq(jurors.id, id))),
          () => new JurorNotFound(),
        );

        yield* authorize(caller, "judging:write", row.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new JurorNotFound())),
        );

        return row;
      });

      const normalizeAssignments = Effect.fn("JurorsService.normalizeAssignments")(function* (
        competitionId: string,
        raw: ReadonlyArray<JurorAssignment>,
      ) {
        if (raw.length === 0) {
          const empty: Array<NormalizedAssignment> = [];

          return empty;
        }

        const uniqueRoundIds = [...new Set(raw.map((item) => item.round_id))];

        const foundRounds = yield* database.query((db) =>
          db
            .select({
              id: rounds.id,
              voters: rounds.voters,
              splitBy: rounds.splitBy,
            })
            .from(rounds)
            .where(
              and(
                inArray(rounds.id, uniqueRoundIds),
                eq(rounds.competitionId, competitionId),
                isNull(rounds.deletedAt),
              ),
            ),
        );

        const roundById = new Map(foundRounds.map((round) => [round.id, round]));

        if (roundById.size !== uniqueRoundIds.length) {
          return yield* new RoundNotFound();
        }

        const topicIds = new Set<string>();
        const classIds = new Set<string>();
        const divisionIds = new Set<string>();
        const seen = new Set<string>();
        const normalized: Array<NormalizedAssignment> = [];

        for (const item of raw) {
          const round = roundById.get(item.round_id)!;

          if (round.voters !== "jury") {
            return yield* new NotJuryRound();
          }

          const topicId = item.topic_id ?? null;
          const classId = item.class_id ?? null;
          const divisionId = item.division_id ?? null;

          const validSlice =
            (round.splitBy === "none" && !topicId && !classId && !divisionId) ||
            (round.splitBy === "topic" && !!topicId && !classId && !divisionId) ||
            (round.splitBy === "class" && !topicId && !!classId && !divisionId) ||
            (round.splitBy === "division" && !topicId && !classId && !!divisionId);

          if (!validSlice) {
            return yield* new InvalidJurorAssignment();
          }

          if (topicId) {
            topicIds.add(topicId);
          }

          if (classId) {
            classIds.add(classId);
          }

          if (divisionId) {
            divisionIds.add(divisionId);
          }

          const next: NormalizedAssignment = { roundId: round.id, topicId, classId, divisionId };
          const key = assignmentKey(next);

          if (!seen.has(key)) {
            seen.add(key);
            normalized.push(next);
          }
        }

        for (const topicId of topicIds) {
          if (!(yield* hasLiveTopic(competitionId, topicId))) {
            return yield* new TopicNotFound();
          }
        }

        for (const classId of classIds) {
          if (!(yield* hasLiveClass(competitionId, classId))) {
            return yield* new ClassNotFound();
          }
        }

        for (const divisionId of divisionIds) {
          if (!(yield* hasLiveDivision(competitionId, divisionId))) {
            return yield* new DivisionNotFound();
          }
        }

        return normalized;
      });

      const syncBallots = Effect.fn("JurorsService.syncBallots")(function* (
        jurorId: string,
        desired: ReadonlyArray<NormalizedAssignment>,
      ) {
        const existing = yield* database.query((db) =>
          db
            .select({
              id: ballots.id,
              roundId: ballots.roundId,
              topicId: ballots.topicId,
              classId: ballots.classId,
              divisionId: ballots.divisionId,
              revokedAt: ballots.revokedAt,
            })
            .from(ballots)
            .where(eq(ballots.jurorId, jurorId)),
        );

        const desiredKeys = new Set(desired.map(assignmentKey));
        const activeByKey = new Map<string, string>();
        const revokedByKey = new Map<string, string>();

        for (const row of existing) {
          const key = assignmentKey(row);

          if (row.revokedAt === null) {
            activeByKey.set(key, row.id);
          } else if (!revokedByKey.has(key)) {
            revokedByKey.set(key, row.id);
          }
        }

        const toRevoke: Array<string> = [];

        for (const [key, id] of activeByKey) {
          if (!desiredKeys.has(key)) {
            toRevoke.push(id);
          }
        }

        if (toRevoke.length > 0) {
          yield* database.query((db) =>
            db
              .update(ballots)
              .set({ revokedAt: sql`now()` })
              .where(inArray(ballots.id, toRevoke)),
          );
        }

        const toRestore: Array<string> = [];
        const toInsert: Array<NormalizedAssignment> = [];

        for (const item of desired) {
          const key = assignmentKey(item);

          if (activeByKey.has(key)) {
            continue;
          }

          const revokedId = revokedByKey.get(key);

          if (revokedId) {
            toRestore.push(revokedId);
          } else {
            toInsert.push(item);
          }
        }

        if (toRestore.length > 0) {
          yield* database.query((db) =>
            db.update(ballots).set({ revokedAt: null }).where(inArray(ballots.id, toRestore)),
          );
        }

        if (toInsert.length > 0) {
          yield* database.query((db) =>
            db
              .insert(ballots)
              .values(
                toInsert.map((item) => ({
                  roundId: item.roundId,
                  jurorId,
                  topicId: item.topicId,
                  classId: item.classId,
                  divisionId: item.divisionId,
                })),
              )
              .onConflictDoNothing(),
          );
        }
      });

      const invite = Effect.fn("JurorsService.invite")(function* (caller: User, input: JurorCreate) {
        yield* authorizeCompetition(caller, "judging:write", input.competition_id);

        const assignments = yield* normalizeAssignments(input.competition_id, input.assignments ?? []);
        const token = newToken(JUROR_TOKEN_PREFIX);
        const tokenHash = yield* Effect.promise(() => hashToken(token));

        const createdId = yield* database.transaction(
          Effect.gen(function* () {
            const created = yield* database.firstRowOrFail(
              (db) =>
                db
                  .insert(jurors)
                  .values({
                    competitionId: input.competition_id,
                    name: input.name,
                    email: input.email.toLowerCase(),
                    note: input.note ?? null,
                    expiresAt: input.expires_at ?? null,
                    tokenHash,
                  })
                  .onConflictDoNothing()
                  .returning({ id: jurors.id }),
              () => new JurorAlreadyInvited(),
            );

            if (assignments.length > 0) {
              yield* database.query((db) =>
                db.insert(ballots).values(
                  assignments.map((item) => ({
                    roundId: item.roundId,
                    jurorId: created.id,
                    topicId: item.topicId,
                    classId: item.classId,
                    divisionId: item.divisionId,
                  })),
                ),
              );
            }

            return created.id;
          }),
        );

        return { juror: yield* get(caller, createdId).pipe(Effect.orDie), token };
      });

      const update = Effect.fn("JurorsService.update")(function* (caller: User, id: string, patch: JurorUpdate) {
        const current = yield* writableJuror(caller, id);

        const assignments =
          patch.assignments !== undefined
            ? yield* normalizeAssignments(current.competitionId, patch.assignments)
            : undefined;

        yield* database.transaction(
          Effect.gen(function* () {
            if (patch.name !== undefined || patch.note !== undefined || patch.expires_at !== undefined) {
              yield* database.query((db) =>
                db
                  .update(jurors)
                  .set({
                    name: patch.name,
                    note: patch.note,
                    expiresAt: patch.expires_at,
                    updatedAt: sql`now()`,
                  })
                  .where(and(eq(jurors.id, id), isNull(jurors.revokedAt))),
              );
            }

            if (assignments !== undefined) {
              yield* syncBallots(id, assignments);
            }
          }),
        );

        return yield* get(caller, id);
      });

      const renewToken = Effect.fn("JurorsService.renewToken")(function* (caller: User, id: string) {
        yield* writableJuror(caller, id);

        const token = newToken(JUROR_TOKEN_PREFIX);
        const tokenHash = yield* Effect.promise(() => hashToken(token));

        yield* database.query((db) =>
          db
            .update(jurors)
            .set({ tokenHash, updatedAt: sql`now()` })
            .where(and(eq(jurors.id, id), isNull(jurors.revokedAt))),
        );

        return { juror: yield* get(caller, id), token };
      });

      const revoke = Effect.fn("JurorsService.revoke")(function* (caller: User, id: string) {
        yield* writableJuror(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            yield* database.query((db) =>
              db
                .update(jurors)
                .set({ revokedAt: sql`now()`, tokenHash: null, updatedAt: sql`now()` })
                .where(and(eq(jurors.id, id), isNull(jurors.revokedAt))),
            );

            yield* database.query((db) =>
              db
                .update(ballots)
                .set({ revokedAt: sql`now()` })
                .where(and(eq(ballots.jurorId, id), isNull(ballots.revokedAt))),
            );
          }),
        );
      });

      const listVotes = Effect.fn("JurorsService.votes")(function* (caller: User, id: string) {
        yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: jurors.id })
              .from(jurors)
              .where(and(readable(caller), eq(jurors.id, id))),
          () => new JurorNotFound(),
        );

        const rows = yield* database.query((db) =>
          db
            .select({
              ballot_id: ballots.id,
              round_id: ballots.roundId,
              round_name: rounds.name,
              target: rounds.target,
              method: rounds.method,
              topic_id: ballots.topicId,
              class_id: ballots.classId,
              division_id: ballots.divisionId,
              submission_id: votes.submissionId,
              series_participant_id: votes.participantId,
              sub_participant_id: submissionParticipant.id,
              sub_first_name: submissionParticipant.firstName,
              sub_last_name: submissionParticipant.lastName,
              ser_participant_id: seriesParticipant.id,
              ser_first_name: seriesParticipant.firstName,
              ser_last_name: seriesParticipant.lastName,
              value: votes.value,
              favorite: votes.favorite,
              note: votes.note,
            })
            .from(votes)
            .innerJoin(ballots, eq(ballots.id, votes.ballotId))
            .innerJoin(rounds, eq(rounds.id, ballots.roundId))
            .leftJoin(submissions, eq(submissions.id, votes.submissionId))
            .leftJoin(submissionParticipant, eq(submissionParticipant.id, submissions.participantId))
            .leftJoin(seriesParticipant, eq(seriesParticipant.id, votes.participantId))
            .where(and(eq(ballots.jurorId, id), isNull(ballots.revokedAt), isNull(rounds.deletedAt)))
            .orderBy(desc(votes.favorite), desc(votes.value), votes.createdAt),
        );

        const items: Array<JurorVoteEntry> = [];

        for (const row of rows) {
          const entryId = row.submission_id ?? row.series_participant_id;
          const participantId = row.sub_participant_id ?? row.ser_participant_id;

          if (!entryId || !participantId) {
            continue;
          }

          items.push({
            ballot_id: row.ballot_id,
            round_id: row.round_id,
            round_name: row.round_name,
            target: row.target,
            method: row.method,
            topic_id: row.topic_id,
            class_id: row.class_id,
            division_id: row.division_id,
            entry_id: entryId,
            submission_id: row.submission_id,
            participant_id: participantId,
            participant_first_name: row.sub_first_name ?? row.ser_first_name ?? "",
            participant_last_name: row.sub_last_name ?? row.ser_last_name ?? "",
            value: row.value,
            favorite: row.favorite,
            note: row.note,
          });
        }

        return { items };
      });

      return JurorsService.of({ list, get, votes: listVotes, invite, update, renewToken, revoke });
    }),
  );
}
