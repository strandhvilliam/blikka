import {
  findingSignature,
  type PhotoValidationEntry,
  summarizeFindings,
  validatePhotoSet,
  type ValidationFindingCode,
  type ValidationRule,
  type ValidationRuleKey,
  type ValidationStatus,
  type ValidationSummary,
} from "@blikka/photos/validate";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { ParticipantNotFound } from "../participants/schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { type ClassRange, topicWindows } from "../topics/availableTopics.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import {
  type ParticipantValidation,
  type PersistedValidationFinding,
  type RevalidateCompetitionResponse,
  ValidationFindingNotFound,
} from "./schemas.ts";

const { classes, competitions, participants, photos, submissions, validationFindings } = model;

const INSERT_FINDINGS_CHUNK_SIZE = 500;

type SubmittedPhotoRow = {
  readonly topicId: string;
  readonly createdAt: Date;
  readonly photoId: string | null;
  readonly contentType: string | null;
  readonly byteSize: number | null;
  readonly etag: string | null;
  readonly headerHash: string | null;
  readonly exif: model.PhotoExif | null;
};

type ExistingFindingRow = {
  readonly rule: ValidationRuleKey;
  readonly code: ValidationFindingCode;
  readonly topicIds: ReadonlyArray<string>;
  readonly photoIds: ReadonlyArray<string>;
  readonly overruledAt: Date | null;
  readonly overruledBy: string | null;
};

type EvaluationParticipant = {
  readonly id: string;
  readonly competitionId: string;
  readonly classId: string | null;
  readonly createdAt: Date;
  readonly registeredAt: Date | null;
};

type EvaluationCompetition = {
  readonly opensAt: Date | null;
  readonly closesAt: Date | null;
  readonly topicsInSequence: boolean;
  readonly minutesPerTopic: number | null;
  readonly validationRules: ReadonlyArray<ValidationRule>;
};

type EvaluationTopic = {
  readonly id: string;
  readonly name: string;
  readonly position: number;
  readonly opensAt: Date | null;
  readonly closesAt: Date | null;
};

const evaluateParticipantRows = (
  participant: EvaluationParticipant,
  competition: EvaluationCompetition,
  liveTopics: ReadonlyArray<EvaluationTopic>,
  classRange: ClassRange | null,
  submittedRows: ReadonlyArray<SubmittedPhotoRow>,
  existingFindings: ReadonlyArray<ExistingFindingRow>,
) => {
  const windows = topicWindows(
    {
      opensAt: competition.opensAt,
      closesAt: competition.closesAt,
      topicsInSequence: competition.topicsInSequence,
      minutesPerTopic: competition.minutesPerTopic,
      topics: liveTopics,
    },
    {
      createdAt: participant.createdAt,
      registeredAt: participant.registeredAt,
      class: classRange,
    },
    submittedRows.map((row) => ({ topicId: row.topicId, createdAt: row.createdAt })),
  );

  const windowByTopic = new Map(windows.map((window) => [window.topic.id, window]));
  const entries: Array<PhotoValidationEntry> = [];

  for (const row of submittedRows) {
    if (row.photoId === null) {
      continue;
    }

    const window = windowByTopic.get(row.topicId);

    if (!window) {
      continue;
    }

    entries.push({
      topic_id: row.topicId,
      position: window.topic.position,
      photo_id: row.photoId,
      topic_opens_at: window.opensAt,
      topic_closes_at: window.deadline,
      content_type: row.contentType,
      byte_size: row.byteSize,
      etag: row.etag,
      header_hash: row.headerHash,
      exif: row.exif,
    });
  }

  const evaluated = validatePhotoSet({
    rules: competition.validationRules,
    competition: {
      opens_at: competition.opensAt,
      closes_at: competition.closesAt,
    },
    entries,
  });

  const preservedOverrules = new Map<string, { readonly overruledAt: Date; readonly overruledBy: string | null }>();

  for (const existing of existingFindings) {
    if (existing.overruledAt !== null) {
      const sig = findingSignature({
        rule: existing.rule,
        code: existing.code,
        topic_ids: existing.topicIds,
        photo_ids: existing.photoIds,
      });

      preservedOverrules.set(sig, {
        overruledAt: existing.overruledAt,
        overruledBy: existing.overruledBy,
      });
    }
  }

  const rowsToInsert = evaluated.findings.map((finding) => {
    const sig = findingSignature(finding);
    const preserved = preservedOverrules.get(sig);

    return {
      competitionId: participant.competitionId,
      participantId: participant.id,
      rule: finding.rule,
      code: finding.code,
      severity: finding.severity,
      outcome: finding.outcome,
      topicIds: finding.topic_ids,
      photoIds: finding.photo_ids,
      details: finding.details,
      overruledAt: preserved?.overruledAt ?? null,
      overruledBy: preserved?.overruledBy ?? null,
    };
  });

  const hasEnabledRules = competition.validationRules.some((rule) => rule.enabled);

  const counts = summarizeFindings(
    rowsToInsert.map((row) => ({
      outcome: row.outcome,
      severity: row.severity,
      topic_ids: row.topicIds,
      overruled_at: row.overruledAt,
    })),
    hasEnabledRules,
    entries.length > 0,
  );

  const activeFlagCount = counts.failed_count + counts.unverified_count;

  return {
    rowsToInsert,
    status: counts.status,
    activeFlagCount,
    summary: {
      ...counts,
      findings: evaluated.findings,
    } satisfies ValidationSummary,
  };
};

export type LoadedParticipantEvaluation = {
  readonly participant: EvaluationParticipant;
  readonly competition: EvaluationCompetition;
  readonly liveTopics: ReadonlyArray<EvaluationTopic>;
  readonly classRange: ClassRange | null;
};

export type PersistedEvaluationResult = {
  readonly summary: ValidationSummary;
  readonly status: ValidationStatus;
  readonly activeFlagCount: number;
};

const findingColumns = {
  id: validationFindings.id,
  participant_id: validationFindings.participantId,
  rule: validationFindings.rule,
  code: validationFindings.code,
  severity: validationFindings.severity,
  outcome: validationFindings.outcome,
  topic_ids: validationFindings.topicIds,
  photo_ids: validationFindings.photoIds,
  details: validationFindings.details,
  overruled_at: validationFindings.overruledAt,
  overruled_by: validationFindings.overruledBy,
  created_at: validationFindings.createdAt,
  updated_at: validationFindings.updatedAt,
};

export class ValidationsService extends Context.Service<
  ValidationsService,
  {
    readonly evaluateParticipant: (participantId: string) => Effect.Effect<ValidationSummary>;
    readonly persistLoadedFindings: (loaded: LoadedParticipantEvaluation) => Effect.Effect<PersistedEvaluationResult>;
    readonly revalidateCompetition: (competitionId: string) => Effect.Effect<number>;
    readonly getParticipant: (
      caller: User,
      participantId: string,
    ) => Effect.Effect<ParticipantValidation, ParticipantNotFound>;
    readonly overruleFinding: (
      caller: User,
      findingId: string,
      overruled: boolean,
    ) => Effect.Effect<PersistedValidationFinding, ValidationFindingNotFound | PermissionDenied>;
    readonly rerunCompetition: (
      caller: User,
      competitionId: string,
    ) => Effect.Effect<RevalidateCompetitionResponse, CompetitionNotFound | PermissionDenied>;
  }
>()("blikka/validations/ValidationsService") {
  static readonly layer = Layer.effect(
    ValidationsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const { authorizeCompetition, selectAccessibleCompetitionIds } = yield* PermissionsService;
      const { listLiveTopics } = yield* TopicRepo;

      const persistLoadedFindings = Effect.fn("ValidationsService.persistLoadedFindings")(function* (
        loaded: LoadedParticipantEvaluation,
      ): Effect.fn.Return<PersistedEvaluationResult> {
        const { participant, competition, liveTopics, classRange } = loaded;
        const concurrency = yield* database.concurrency;

        const [submittedRows, existingFindings] = yield* Effect.all(
          [
            database.query((db) =>
              db
                .select({
                  topicId: submissions.topicId,
                  createdAt: submissions.createdAt,
                  photoId: photos.id,
                  contentType: photos.contentType,
                  byteSize: photos.byteSize,
                  etag: photos.etag,
                  headerHash: photos.headerHash,
                  exif: photos.exif,
                })
                .from(submissions)
                .leftJoin(photos, eq(photos.id, submissions.photoId))
                .where(eq(submissions.participantId, participant.id)),
            ),
            database.query((db) =>
              db
                .select({
                  rule: validationFindings.rule,
                  code: validationFindings.code,
                  topicIds: validationFindings.topicIds,
                  photoIds: validationFindings.photoIds,
                  overruledAt: validationFindings.overruledAt,
                  overruledBy: validationFindings.overruledBy,
                })
                .from(validationFindings)
                .where(eq(validationFindings.participantId, participant.id)),
            ),
          ],
          { concurrency },
        );

        const result = evaluateParticipantRows(
          participant,
          competition,
          liveTopics,
          classRange,
          submittedRows,
          existingFindings,
        );

        if (existingFindings.length > 0) {
          yield* database.query((db) =>
            db.delete(validationFindings).where(eq(validationFindings.participantId, participant.id)),
          );
        }

        if (result.rowsToInsert.length > 0) {
          yield* database.query((db) => db.insert(validationFindings).values(result.rowsToInsert));
        }

        return {
          summary: result.summary,
          status: result.status,
          activeFlagCount: result.activeFlagCount,
        };
      });

      const persistParticipantEvaluation = Effect.fn("ValidationsService.persistParticipantEvaluation")(function* (
        participant: EvaluationParticipant,
        competition: EvaluationCompetition,
        liveTopics: ReadonlyArray<EvaluationTopic>,
        classRange: ClassRange | null,
      ): Effect.fn.Return<ValidationSummary> {
        const result = yield* persistLoadedFindings({
          participant,
          competition,
          liveTopics,
          classRange,
        });

        yield* database.query((db) =>
          db
            .update(participants)
            .set({
              validationStatus: result.status,
              validationFlagCount: result.activeFlagCount,
            })
            .where(eq(participants.id, participant.id)),
        );

        return result.summary;
      });

      const evaluateParticipant = Effect.fn("ValidationsService.evaluateParticipant")(function* (
        participantId: string,
      ): Effect.fn.Return<ValidationSummary> {
        const row = yield* database.firstRow((db) =>
          db
            .select({
              id: participants.id,
              competitionId: participants.competitionId,
              classId: participants.classId,
              createdAt: participants.createdAt,
              registeredAt: participants.registeredAt,
              opensAt: competitions.opensAt,
              closesAt: competitions.closesAt,
              topicsInSequence: competitions.topicsInSequence,
              minutesPerTopic: competitions.minutesPerTopic,
              validationRules: competitions.validationRules,
            })
            .from(participants)
            .innerJoin(competitions, eq(competitions.id, participants.competitionId))
            .where(
              and(eq(participants.id, participantId), isNull(participants.deletedAt), isNull(competitions.deletedAt)),
            ),
        );

        if (!row) {
          return {
            status: "none",
            findings: [],
            failed_count: 0,
            blocking_count: 0,
            warning_count: 0,
            unverified_count: 0,
          };
        }

        const concurrency = yield* database.concurrency;

        const [liveTopics, classRange] = yield* Effect.all(
          [
            listLiveTopics(row.competitionId),
            row.classId
              ? database.firstRow((db) =>
                  db
                    .select({ firstPosition: classes.firstPosition, topicCount: classes.topicCount })
                    .from(classes)
                    .where(and(eq(classes.id, row.classId!), isNull(classes.deletedAt))),
                )
              : Effect.undefined,
          ],
          { concurrency },
        );

        return yield* persistParticipantEvaluation(
          {
            id: row.id,
            competitionId: row.competitionId,
            classId: row.classId,
            createdAt: row.createdAt,
            registeredAt: row.registeredAt,
          },
          {
            opensAt: row.opensAt,
            closesAt: row.closesAt,
            topicsInSequence: row.topicsInSequence,
            minutesPerTopic: row.minutesPerTopic,
            validationRules: row.validationRules,
          },
          liveTopics,
          classRange ?? null,
        );
      });

      const revalidateCompetition = Effect.fn("ValidationsService.revalidateCompetition")(function* (
        competitionId: string,
      ): Effect.fn.Return<number> {
        const competition = yield* database.firstRow((db) =>
          db
            .select({
              opensAt: competitions.opensAt,
              closesAt: competitions.closesAt,
              topicsInSequence: competitions.topicsInSequence,
              minutesPerTopic: competitions.minutesPerTopic,
              validationRules: competitions.validationRules,
            })
            .from(competitions)
            .where(and(eq(competitions.id, competitionId), isNull(competitions.deletedAt))),
        );

        if (!competition) {
          return 0;
        }

        const concurrency = yield* database.concurrency;

        const [liveTopics, classRows, participantRows, allSubmittedRows, allExistingFindings] = yield* Effect.all(
          [
            listLiveTopics(competitionId),
            database.query((db) =>
              db
                .select({ id: classes.id, firstPosition: classes.firstPosition, topicCount: classes.topicCount })
                .from(classes)
                .where(and(eq(classes.competitionId, competitionId), isNull(classes.deletedAt))),
            ),
            database.query((db) =>
              db
                .select({
                  id: participants.id,
                  competitionId: participants.competitionId,
                  classId: participants.classId,
                  createdAt: participants.createdAt,
                  registeredAt: participants.registeredAt,
                  validationStatus: participants.validationStatus,
                  validationFlagCount: participants.validationFlagCount,
                })
                .from(participants)
                .where(and(eq(participants.competitionId, competitionId), isNull(participants.deletedAt)))
                .orderBy(asc(participants.id)),
            ),
            database.query((db) =>
              db
                .select({
                  participantId: submissions.participantId,
                  topicId: submissions.topicId,
                  createdAt: submissions.createdAt,
                  photoId: photos.id,
                  contentType: photos.contentType,
                  byteSize: photos.byteSize,
                  etag: photos.etag,
                  headerHash: photos.headerHash,
                  exif: photos.exif,
                })
                .from(submissions)
                .innerJoin(participants, eq(participants.id, submissions.participantId))
                .leftJoin(photos, eq(photos.id, submissions.photoId))
                .where(and(eq(participants.competitionId, competitionId), isNull(participants.deletedAt))),
            ),
            database.query((db) =>
              db
                .select({
                  participantId: validationFindings.participantId,
                  rule: validationFindings.rule,
                  code: validationFindings.code,
                  topicIds: validationFindings.topicIds,
                  photoIds: validationFindings.photoIds,
                  overruledAt: validationFindings.overruledAt,
                  overruledBy: validationFindings.overruledBy,
                })
                .from(validationFindings)
                .where(eq(validationFindings.competitionId, competitionId)),
            ),
          ],
          { concurrency },
        );

        if (participantRows.length === 0) {
          return 0;
        }

        const classById = new Map<string, ClassRange>(
          classRows.map((row) => [row.id, { firstPosition: row.firstPosition, topicCount: row.topicCount }]),
        );

        const submittedByParticipant = Map.groupBy(allSubmittedRows, (row) => row.participantId);
        const existingByParticipant = Map.groupBy(allExistingFindings, (row) => row.participantId);

        const allRowsToInsert: Array<ReturnType<typeof evaluateParticipantRows>["rowsToInsert"][number]> = [];
        const updatedIds: Array<string> = [];
        const updatedStatuses: Array<ValidationStatus> = [];
        const updatedFlagCounts: Array<number> = [];

        for (const participant of participantRows) {
          const result = evaluateParticipantRows(
            participant,
            competition,
            liveTopics,
            participant.classId ? (classById.get(participant.classId) ?? null) : null,
            submittedByParticipant.get(participant.id) ?? [],
            existingByParticipant.get(participant.id) ?? [],
          );

          for (const row of result.rowsToInsert) {
            allRowsToInsert.push(row);
          }

          if (
            participant.validationStatus !== result.status ||
            participant.validationFlagCount !== result.activeFlagCount
          ) {
            updatedIds.push(participant.id);
            updatedStatuses.push(result.status);
            updatedFlagCounts.push(result.activeFlagCount);
          }
        }

        const participantIds = participantRows.map((row) => row.id);

        if (allExistingFindings.length > 0) {
          yield* database.query((db) =>
            db
              .delete(validationFindings)
              .where(
                and(
                  eq(validationFindings.competitionId, competitionId),
                  sql`${validationFindings.participantId} = any(${sql.param(participantIds)}::uuid[])`,
                ),
              ),
          );
        }

        if (allRowsToInsert.length > 0) {
          yield* Effect.forEach(
            Arr.chunksOf(allRowsToInsert, INSERT_FINDINGS_CHUNK_SIZE),
            (chunk) => database.query((db) => db.insert(validationFindings).values(chunk)),
            { concurrency: 1 },
          );
        }

        if (updatedIds.length > 0) {
          yield* database.query((db) =>
            db.execute(sql`
              update ${participants}
              set validation_status = v.status,
                  validation_flag_count = v.flag_count,
                  updated_at = now()
              from unnest(
                ${sql.param(updatedIds)}::uuid[],
                ${sql.param(updatedStatuses)}::text[],
                ${sql.param(updatedFlagCounts)}::int[]
              ) as v(id, status, flag_count)
              where ${participants.id} = v.id
            `),
          );
        }

        return participantRows.length;
      });

      const getParticipant = Effect.fn("ValidationsService.getParticipant")(function* (
        caller: User,
        participantId: string,
      ) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: participants.id,
                validationRules: competitions.validationRules,
                photoCount: sql<number>`(
                  select count(*)::int from ${submissions}
                  where ${submissions.participantId} = ${participants.id} and ${submissions.photoId} is not null
                )`,
              })
              .from(participants)
              .innerJoin(competitions, eq(competitions.id, participants.competitionId))
              .where(
                and(
                  eq(participants.id, participantId),
                  inArray(participants.competitionId, selectAccessibleCompetitionIds(caller, "participants:read")),
                  isNull(participants.deletedAt),
                  isNull(competitions.deletedAt),
                ),
              ),
          () => new ParticipantNotFound(),
        );

        const findings = yield* database.query((db) =>
          db
            .select(findingColumns)
            .from(validationFindings)
            .where(eq(validationFindings.participantId, participantId))
            .orderBy(asc(validationFindings.createdAt), asc(validationFindings.id)),
        );

        const hasEnabledRules = row.validationRules.some((rule) => rule.enabled);
        const counts = summarizeFindings(findings, hasEnabledRules, row.photoCount > 0);

        return {
          participant_id: participantId,
          ...counts,
          findings,
        } satisfies ParticipantValidation;
      });

      const overruleFinding = Effect.fn("ValidationsService.overruleFinding")(function* (
        caller: User,
        findingId: string,
        overruled: boolean,
      ) {
        const existing = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: validationFindings.id,
                competitionId: validationFindings.competitionId,
                participantId: validationFindings.participantId,
                validationRules: competitions.validationRules,
              })
              .from(validationFindings)
              .innerJoin(competitions, eq(competitions.id, validationFindings.competitionId))
              .where(
                and(
                  eq(validationFindings.id, findingId),
                  inArray(
                    validationFindings.competitionId,
                    selectAccessibleCompetitionIds(caller, "participants:read"),
                  ),
                  isNull(competitions.deletedAt),
                ),
              ),
          () => new ValidationFindingNotFound(),
        );

        yield* authorizeCompetition(caller, "participants:write", existing.competitionId).pipe(
          Effect.catchTag("CompetitionNotFound", () => Effect.fail(new ValidationFindingNotFound())),
        );

        return yield* database.transaction(
          Effect.gen(function* () {
            const updated = yield* database.firstRowOrFail(
              (db) =>
                db
                  .update(validationFindings)
                  .set({
                    overruledAt: overruled ? sql`now()` : null,
                    overruledBy: overruled ? caller.id : null,
                    updatedAt: sql`now()`,
                  })
                  .where(eq(validationFindings.id, findingId))
                  .returning(findingColumns),
              () => new ValidationFindingNotFound(),
            );

            const [allFindings, photoCountRow] = yield* Effect.all(
              [
                database.query((db) =>
                  db
                    .select({
                      outcome: validationFindings.outcome,
                      severity: validationFindings.severity,
                      topic_ids: validationFindings.topicIds,
                      overruled_at: validationFindings.overruledAt,
                    })
                    .from(validationFindings)
                    .where(eq(validationFindings.participantId, existing.participantId)),
                ),
                database.firstRow((db) =>
                  db
                    .select({
                      count: sql<number>`count(*)::int`,
                    })
                    .from(submissions)
                    .where(
                      and(
                        eq(submissions.participantId, existing.participantId),
                        sql`${submissions.photoId} is not null`,
                      ),
                    ),
                ),
              ],
              { concurrency: yield* database.concurrency },
            );

            const hasEnabledRules = existing.validationRules.some((rule) => rule.enabled);
            const counts = summarizeFindings(allFindings, hasEnabledRules, (photoCountRow?.count ?? 0) > 0);
            const activeFlagCount = counts.failed_count + counts.unverified_count;

            yield* database.query((db) =>
              db
                .update(participants)
                .set({
                  validationStatus: counts.status,
                  validationFlagCount: activeFlagCount,
                })
                .where(eq(participants.id, existing.participantId)),
            );

            return updated;
          }),
        );
      });

      const rerunCompetition = Effect.fn("ValidationsService.rerunCompetition")(function* (
        caller: User,
        competitionId: string,
      ) {
        yield* authorizeCompetition(caller, "competitions:write", competitionId);

        const revalidated = yield* database.transaction(revalidateCompetition(competitionId));

        return { revalidated };
      });

      return ValidationsService.of({
        evaluateParticipant,
        persistLoadedFindings,
        revalidateCompetition,
        getParticipant,
        overruleFinding,
        rerunCompetition,
      });
    }),
  );
}
