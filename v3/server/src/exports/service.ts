import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { EXPORT_TOKEN_PREFIX } from "../auth/ExportSession.ts";
import { hashTokenEffect, newToken } from "../auth/tokens.ts";
import { ClassNotFound } from "../classes/schemas.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { fullName } from "../participants/name.ts";
import { ParticipantNotFound } from "../participants/schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { RoundNotFound } from "../rounds/schemas.ts";
import { Storage } from "../storage/Storage.ts";
import { TopicNotFound } from "../topics/schemas.ts";
import {
  buildExportPlan,
  buildSubmissionsCsv,
  type ExportContactSheetRow,
  exportMetaObjectKey,
  exportPageObjectKey,
  type ExportPhotoRow,
  paginateExportItems,
  sanitizePathSegment,
} from "./format.ts";
import {
  EXPORT_PAGE_SIZE,
  EXPORT_TTL_SECONDS,
  EXPORT_URL_TTL_SECONDS,
  ExportCorrupted,
  type ExportCreatePayload,
  ExportEmpty,
  ExportExpired,
  ExportInvalidScope,
  type ExportLayout,
  type ExportList,
  type ExportManifestInfo,
  type ExportManifestItem,
  type ExportManifestPage,
  ExportNotFound,
  ExportPageNotFound,
  type ExportScope,
  type ExportSummary,
  ExportTokenInvalid,
  type ExportWithToken,
  StoredExportPage,
  type StoredExportPageItem,
} from "./schemas.ts";

const {
  classes,
  competitions,
  divisions,
  exports: exportsTable,
  participants,
  photos,
  roundEntries,
  rounds,
  submissions,
  topics,
} = model;

const STORAGE_WRITE_CONCURRENCY = 8;
const PRESIGN_CONCURRENCY = 16;

const decodeStoredPage = Schema.decodeUnknownOption(Schema.fromJsonString(StoredExportPage));
const encodeStoredPage = Schema.encodeSync(Schema.fromJsonString(StoredExportPage));

const exportSummaryColumns = {
  id: exportsTable.id,
  competition_id: exportsTable.competitionId,
  created_by: exportsTable.createdBy,
  scope: exportsTable.scope,
  scope_id: exportsTable.scopeId,
  layout: exportsTable.layout,
  anonymize: exportsTable.anonymize,
  include_contact_sheets: exportsTable.includeContactSheets,
  include_metadata_csv: exportsTable.includeMetadataCsv,
  total_files: exportsTable.totalFiles,
  total_bytes: exportsTable.totalBytes,
  page_count: exportsTable.pageCount,
  page_size: exportsTable.pageSize,
  expires_at: exportsTable.expiresAt,
  revoked_at: exportsTable.revokedAt,
  last_accessed_at: exportsTable.lastAccessedAt,
  created_at: exportsTable.createdAt,
  updated_at: exportsTable.updatedAt,
};

type ScopeFilter =
  | { readonly kind: "all" }
  | { readonly kind: "class"; readonly classId: string }
  | { readonly kind: "topic"; readonly topicId: string }
  | { readonly kind: "participant"; readonly participantId: string }
  | { readonly kind: "round_photos"; readonly submissionIds: ReadonlyArray<string> }
  | { readonly kind: "round_series"; readonly participantIds: ReadonlyArray<string> };

const sumByteSize = (items: ReadonlyArray<StoredExportPageItem>): number => {
  let total = 0;

  for (const item of items) {
    total += item.byte_size;
  }

  return total;
};

const exportStorageKeys = (
  competitionId: string,
  exportId: string,
  pageCount: number,
  includeMetadataCsv: boolean,
): ReadonlyArray<string> => {
  const keys: Array<string> = [];

  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    keys.push(exportPageObjectKey(competitionId, exportId, pageIndex));
  }

  if (includeMetadataCsv) {
    keys.push(exportMetaObjectKey(competitionId, exportId, "submissions.csv"));
  }

  return keys;
};

export class ExportsService extends Context.Service<
  ExportsService,
  {
    readonly list: (caller: User, competitionId: string) => Effect.Effect<ExportList, CompetitionNotFound>;
    readonly create: (
      caller: User,
      competitionId: string,
      payload: ExportCreatePayload,
    ) => Effect.Effect<
      ExportWithToken,
      | CompetitionNotFound
      | PermissionDenied
      | ExportInvalidScope
      | ExportEmpty
      | ClassNotFound
      | TopicNotFound
      | RoundNotFound
      | ParticipantNotFound
    >;
    readonly revoke: (caller: User, id: string) => Effect.Effect<void, ExportNotFound | PermissionDenied>;
    readonly current: (exportToken: string) => Effect.Effect<ExportManifestInfo, ExportTokenInvalid | ExportExpired>;
    readonly page: (
      exportToken: string,
      pageIndex: number,
    ) => Effect.Effect<ExportManifestPage, ExportTokenInvalid | ExportExpired | ExportPageNotFound | ExportCorrupted>;
  }
>()("blikka/exports/ExportsService") {
  static readonly layer = Layer.effect(
    ExportsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const storage = yield* Storage;
      const { authorize, selectAccessibleCompetitionIds } = yield* PermissionsService;

      const requireCompetition = Effect.fn("ExportsService.requireCompetition")(function* (
        caller: User,
        competitionId: string,
        permission: "submissions:read" | "submissions:write",
      ) {
        const competition = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: competitions.id,
                organizationId: competitions.organizationId,
                name: competitions.name,
                slug: competitions.slug,
                referencePrefix: competitions.referencePrefix,
                referenceDigits: competitions.referenceDigits,
              })
              .from(competitions)
              .where(and(eq(competitions.id, competitionId), isNull(competitions.deletedAt))),
          () => new CompetitionNotFound(),
        );

        yield* authorize(caller, permission, competition.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new CompetitionNotFound())),
        );

        return competition;
      });

      const resolveScopeFilter = Effect.fn("ExportsService.resolveScopeFilter")(function* (
        competitionId: string,
        scope: ExportScope,
        scopeId: string | null,
      ): Effect.fn.Return<
        ScopeFilter,
        ExportInvalidScope | ClassNotFound | TopicNotFound | RoundNotFound | ParticipantNotFound
      > {
        if (scope === "all") {
          if (scopeId !== null) {
            return yield* new ExportInvalidScope();
          }

          return { kind: "all" };
        }

        if (scopeId === null) {
          return yield* new ExportInvalidScope();
        }

        if (scope === "class") {
          yield* database.firstRowOrFail(
            (db) =>
              db
                .select({ id: classes.id })
                .from(classes)
                .where(
                  and(eq(classes.id, scopeId), eq(classes.competitionId, competitionId), isNull(classes.deletedAt)),
                ),
            () => new ClassNotFound(),
          );

          return { kind: "class", classId: scopeId };
        }

        if (scope === "topic") {
          yield* database.firstRowOrFail(
            (db) =>
              db
                .select({ id: topics.id })
                .from(topics)
                .where(and(eq(topics.id, scopeId), eq(topics.competitionId, competitionId), isNull(topics.deletedAt))),
            () => new TopicNotFound(),
          );

          return { kind: "topic", topicId: scopeId };
        }

        if (scope === "participant") {
          yield* database.firstRowOrFail(
            (db) =>
              db
                .select({ id: participants.id })
                .from(participants)
                .where(
                  and(
                    eq(participants.id, scopeId),
                    eq(participants.competitionId, competitionId),
                    isNull(participants.deletedAt),
                  ),
                ),
            () => new ParticipantNotFound(),
          );

          return { kind: "participant", participantId: scopeId };
        }

        const round = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: rounds.id, target: rounds.target })
              .from(rounds)
              .where(and(eq(rounds.id, scopeId), eq(rounds.competitionId, competitionId), isNull(rounds.deletedAt))),
          () => new RoundNotFound(),
        );

        const entries = yield* database.query((db) =>
          db
            .select({
              participantId: roundEntries.participantId,
              submissionId: roundEntries.submissionId,
            })
            .from(roundEntries)
            .where(eq(roundEntries.roundId, round.id)),
        );

        if (round.target === "photo") {
          const submissionIds: Array<string> = [];

          for (const entry of entries) {
            if (entry.submissionId !== null) {
              submissionIds.push(entry.submissionId);
            }
          }

          return { kind: "round_photos", submissionIds };
        }

        const participantIds = Array.from(new Set(entries.map((entry) => entry.participantId)));

        return { kind: "round_series", participantIds };
      });

      const loadPhotos = Effect.fn("ExportsService.loadPhotos")(function* (
        competitionId: string,
        filter: ScopeFilter,
      ): Effect.fn.Return<ReadonlyArray<ExportPhotoRow>> {
        if (filter.kind === "round_photos" && filter.submissionIds.length === 0) {
          return [];
        }

        if (filter.kind === "round_series" && filter.participantIds.length === 0) {
          return [];
        }

        const extraFilter = Match.value(filter).pipe(
          Match.discriminators("kind")({
            all: () => undefined,
            class: ({ classId }) => eq(participants.classId, classId),
            topic: ({ topicId }) => eq(submissions.topicId, topicId),
            participant: ({ participantId }) => eq(participants.id, participantId),
            round_photos: ({ submissionIds }) => inArray(submissions.id, submissionIds),
            round_series: ({ participantIds }) => inArray(participants.id, participantIds),
          }),
          Match.exhaustive,
        );

        const rows = yield* database.query((db) =>
          db
            .select({
              submissionId: submissions.id,
              participantId: participants.id,
              participantReference: participants.reference,
              firstName: participants.firstName,
              lastName: participants.lastName,
              participantEmail: participants.email,
              className: classes.name,
              divisionName: divisions.name,
              topicPosition: topics.position,
              topicName: topics.name,
              objectKey: photos.objectKey,
              contentType: photos.contentType,
              byteSize: photos.byteSize,
              exif: photos.exif,
              submittedAt: submissions.updatedAt,
            })
            .from(submissions)
            .innerJoin(participants, eq(participants.id, submissions.participantId))
            .innerJoin(topics, eq(topics.id, submissions.topicId))
            .innerJoin(photos, eq(photos.id, submissions.photoId))
            .leftJoin(classes, and(eq(classes.id, participants.classId), isNull(classes.deletedAt)))
            .leftJoin(divisions, and(eq(divisions.id, participants.divisionId), isNull(divisions.deletedAt)))
            .where(
              and(
                eq(participants.competitionId, competitionId),
                isNull(participants.deletedAt),
                isNull(topics.deletedAt),
                isNotNull(submissions.photoId),
                extraFilter,
              ),
            )
            .orderBy(asc(participants.reference), asc(topics.position), asc(submissions.id)),
        );

        return rows.map((row) => ({
          submissionId: row.submissionId,
          participantId: row.participantId,
          participantReference: row.participantReference,
          participantName: fullName(row),
          participantEmail: row.participantEmail,
          className: row.className,
          divisionName: row.divisionName,
          topicPosition: row.topicPosition,
          topicName: row.topicName,
          objectKey: row.objectKey,
          contentType: row.contentType,
          byteSize: row.byteSize,
          exif: row.exif,
          submittedAt: row.submittedAt,
        }));
      });

      const resolveToken = Effect.fn("ExportsService.resolveToken")(function* (exportToken: string) {
        const tokenHash = yield* hashTokenEffect(exportToken);

        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: exportsTable.id,
                competitionId: exportsTable.competitionId,
                competitionName: competitions.name,
                competitionSlug: competitions.slug,
                scope: exportsTable.scope,
                scopeId: exportsTable.scopeId,
                layout: exportsTable.layout,
                anonymize: exportsTable.anonymize,
                includeContactSheets: exportsTable.includeContactSheets,
                includeMetadataCsv: exportsTable.includeMetadataCsv,
                totalFiles: exportsTable.totalFiles,
                totalBytes: exportsTable.totalBytes,
                pageCount: exportsTable.pageCount,
                pageSize: exportsTable.pageSize,
                createdAt: exportsTable.createdAt,
                expiresAt: exportsTable.expiresAt,
              })
              .from(exportsTable)
              .innerJoin(competitions, eq(competitions.id, exportsTable.competitionId))
              .where(
                and(
                  eq(exportsTable.tokenHash, tokenHash),
                  isNull(exportsTable.revokedAt),
                  isNull(competitions.deletedAt),
                ),
              ),
          () => new ExportTokenInvalid(),
        );

        if (row.expiresAt.getTime() <= Date.now()) {
          return yield* new ExportExpired();
        }

        return row;
      });

      const list = Effect.fn("ExportsService.list")(function* (
        caller: User,
        competitionId: string,
      ): Effect.fn.Return<ExportList, CompetitionNotFound> {
        yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: competitions.id })
              .from(competitions)
              .where(
                and(
                  eq(competitions.id, competitionId),
                  isNull(competitions.deletedAt),
                  inArray(competitions.id, selectAccessibleCompetitionIds(caller, "submissions:read")),
                ),
              ),
          () => new CompetitionNotFound(),
        );

        const items = yield* database.query((db) =>
          db
            .select(exportSummaryColumns)
            .from(exportsTable)
            .where(and(eq(exportsTable.competitionId, competitionId), isNull(exportsTable.revokedAt)))
            .orderBy(desc(exportsTable.createdAt))
            .limit(50),
        );

        return { items };
      });

      const create = Effect.fn("ExportsService.create")(function* (
        caller: User,
        competitionId: string,
        payload: ExportCreatePayload,
      ): Effect.fn.Return<
        ExportWithToken,
        | CompetitionNotFound
        | PermissionDenied
        | ExportInvalidScope
        | ExportEmpty
        | ClassNotFound
        | TopicNotFound
        | RoundNotFound
        | ParticipantNotFound
      > {
        const competition = yield* requireCompetition(caller, competitionId, "submissions:read");
        const scope: ExportScope = payload.scope ?? "all";
        const scopeId: string | null = payload.scope_id ?? null;
        const layout: ExportLayout = payload.layout ?? "by_participant";
        const anonymize = payload.anonymize ?? false;
        const includeContactSheets = payload.include_contact_sheets ?? false;
        const includeMetadataCsv = payload.include_metadata_csv ?? true;
        const pageSize = payload.page_size ?? EXPORT_PAGE_SIZE;

        const filter = yield* resolveScopeFilter(competitionId, scope, scopeId);
        const photoRows = yield* loadPhotos(competitionId, filter);
        // Contact sheets schema is uncommitted on this branch; wire ready contact_sheets query here once it lands.
        const sheetRows: ReadonlyArray<ExportContactSheetRow> = [];

        if (photoRows.length === 0 && sheetRows.length === 0) {
          return yield* new ExportEmpty();
        }

        const referenceFormat = {
          referencePrefix: competition.referencePrefix,
          referenceDigits: competition.referenceDigits,
        };

        const plan = buildExportPlan({
          competitionSlug: competition.slug,
          referenceFormat,
          layout,
          anonymize,
          photos: photoRows,
          contactSheets: sheetRows,
        });

        const exportId = crypto.randomUUID();
        const slugSegment = sanitizePathSegment(competition.slug, "event");
        const allItems: Array<StoredExportPageItem> = [...plan.items];

        if (includeMetadataCsv && plan.photos.length > 0) {
          const csvBytes = buildSubmissionsCsv(plan.photos, referenceFormat, anonymize);
          const csvKey = exportMetaObjectKey(competitionId, exportId, "submissions.csv");

          yield* storage.put(csvKey, csvBytes, { contentType: "text/csv; charset=utf-8" });

          allItems.push({
            object_key: csvKey,
            path: `${slugSegment}/submissions.csv`,
            byte_size: csvBytes.byteLength,
            content_type: "text/csv; charset=utf-8",
          });
        }

        const pages = paginateExportItems(allItems, pageSize);
        const encoder = new TextEncoder();

        yield* Effect.forEach(
          pages,
          (pageItems, pageIndex) => {
            const encoded = encodeStoredPage({ items: [...pageItems] });
            const key = exportPageObjectKey(competitionId, exportId, pageIndex);

            return storage.put(key, encoder.encode(encoded), { contentType: "application/json" });
          },
          { concurrency: STORAGE_WRITE_CONCURRENCY, discard: true },
        );

        const token = newToken(EXPORT_TOKEN_PREFIX);
        const tokenHash = yield* hashTokenEffect(token);
        const expiresAt = new Date(Date.now() + EXPORT_TTL_SECONDS * 1000);
        const totalBytes = sumByteSize(allItems);

        const row: ExportSummary = yield* database.returningOne((db) =>
          db
            .insert(exportsTable)
            .values({
              id: exportId,
              competitionId,
              createdBy: caller.id,
              tokenHash,
              scope,
              scopeId,
              layout,
              anonymize,
              includeContactSheets,
              includeMetadataCsv,
              totalFiles: allItems.length,
              totalBytes,
              pageCount: pages.length,
              pageSize,
              expiresAt,
            })
            .returning(exportSummaryColumns),
        );

        return { export: row, token };
      });

      const revoke = Effect.fn("ExportsService.revoke")(function* (
        caller: User,
        id: string,
      ): Effect.fn.Return<void, ExportNotFound | PermissionDenied> {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: exportsTable.id,
                competitionId: exportsTable.competitionId,
                organizationId: competitions.organizationId,
                pageCount: exportsTable.pageCount,
                includeMetadataCsv: exportsTable.includeMetadataCsv,
              })
              .from(exportsTable)
              .innerJoin(competitions, eq(competitions.id, exportsTable.competitionId))
              .where(and(eq(exportsTable.id, id), isNull(exportsTable.revokedAt), isNull(competitions.deletedAt))),
          () => new ExportNotFound(),
        );

        yield* authorize(caller, "submissions:read", row.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new ExportNotFound())),
        );

        yield* database.query((db) =>
          db.update(exportsTable).set({ revokedAt: new Date(), tokenHash: null }).where(eq(exportsTable.id, row.id)),
        );

        const keys = exportStorageKeys(row.competitionId, row.id, row.pageCount, row.includeMetadataCsv);

        yield* storage.remove(keys);
      });

      const current = Effect.fn("ExportsService.current")(function* (
        exportToken: string,
      ): Effect.fn.Return<ExportManifestInfo, ExportTokenInvalid | ExportExpired> {
        const row = yield* resolveToken(exportToken);

        yield* database.query((db) =>
          db.update(exportsTable).set({ lastAccessedAt: new Date() }).where(eq(exportsTable.id, row.id)),
        );

        return {
          id: row.id,
          competition_id: row.competitionId,
          competition_name: row.competitionName,
          competition_slug: row.competitionSlug,
          scope: row.scope,
          scope_id: row.scopeId,
          layout: row.layout,
          anonymize: row.anonymize,
          include_contact_sheets: row.includeContactSheets,
          include_metadata_csv: row.includeMetadataCsv,
          total_files: row.totalFiles,
          total_bytes: row.totalBytes,
          page_count: row.pageCount,
          page_size: row.pageSize,
          created_at: row.createdAt,
          expires_at: row.expiresAt,
        };
      });

      const page = Effect.fn("ExportsService.page")(function* (
        exportToken: string,
        pageIndex: number,
      ): Effect.fn.Return<
        ExportManifestPage,
        ExportTokenInvalid | ExportExpired | ExportPageNotFound | ExportCorrupted
      > {
        const row = yield* resolveToken(exportToken);

        if (pageIndex < 0 || pageIndex >= row.pageCount) {
          return yield* new ExportPageNotFound();
        }

        const key = exportPageObjectKey(row.competitionId, row.id, pageIndex);
        const bytes = yield* storage.get(key);

        if (bytes === null) {
          return yield* new ExportCorrupted();
        }

        const decoded = decodeStoredPage(new TextDecoder().decode(bytes));

        if (Option.isNone(decoded)) {
          return yield* new ExportCorrupted();
        }

        const items: Array<ExportManifestItem> = yield* Effect.forEach(
          decoded.value.items,
          (item) =>
            storage
              .presignGet({
                key: item.object_key,
                contentType: item.content_type,
                expiresIn: EXPORT_URL_TTL_SECONDS,
              })
              .pipe(
                Effect.map((url): ExportManifestItem => ({
                  path: item.path,
                  byte_size: item.byte_size,
                  content_type: item.content_type,
                  url,
                })),
              ),
          { concurrency: PRESIGN_CONCURRENCY },
        );

        return {
          page: pageIndex,
          page_count: row.pageCount,
          next_page: pageIndex + 1 < row.pageCount ? pageIndex + 1 : null,
          items,
        };
      });

      return ExportsService.of({
        list,
        create,
        revoke,
        current,
        page,
      });
    }),
  );
}
