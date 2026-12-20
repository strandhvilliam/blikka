import {
  computeContactSheetLayout,
  configFingerprint,
  PAPER_PALETTES,
  resolveContactSheetConfig,
} from "@blikka/photos/contactSheet";
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { LiveCaller } from "../auth/LiveSession.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { ownedParticipantsFilter } from "../participants/ParticipantRepo.ts";
import { ParticipantNotFound } from "../participants/schemas.ts";
import { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { SponsorRepo } from "../sponsors/SponsorRepo.ts";
import { Storage } from "../storage/Storage.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { ContactSheetQueue } from "./ContactSheetQueue.ts";
import { ContactSheetRenderer } from "./ContactSheetRenderer.ts";
import { contactSheetFilename, contactSheetObjectKey, formatReferenceNumber } from "./format.ts";
import {
  CONTACT_SHEET_DOWNLOAD_TTL_SECONDS,
  CONTACT_SHEET_RENDER_URL_TTL_SECONDS,
  type CompetitionContactSheetsSummary,
  type ContactSheet,
  type ContactSheetDownload,
  type ContactSheetJob,
  type ContactSheetList,
  ContactSheetNotFound,
  ContactSheetNotReady,
  type ContactSheetPaperSize,
  type GenerateCompetitionContactSheetsPayload,
  type GenerateCompetitionContactSheetsResponse,
  type ParticipantContactSheetPreview,
  ParticipantHasNoPhotos,
  type RenderSponsorInput,
} from "./schemas.ts";

const { classes, competitions, contactSheets, participants, photos, submissions } = model;

const UPSERT_CONTACT_SHEETS_CHUNK_SIZE = 500;

const sheetColumns = {
  id: contactSheets.id,
  competition_id: contactSheets.competitionId,
  participant_id: contactSheets.participantId,
  paper_size: contactSheets.paperSize,
  config_hash: contactSheets.configHash,
  status: contactSheets.status,
  batch_id: contactSheets.batchId,
  byte_size: contactSheets.byteSize,
  photo_count: contactSheets.photoCount,
  page_count: contactSheets.pageCount,
  error: contactSheets.error,
  generated_at: contactSheets.generatedAt,
  created_at: contactSheets.createdAt,
  updated_at: contactSheets.updatedAt,
};

type DownloadRow = {
  readonly id: string;
  readonly status: model.ContactSheetStatus;
  readonly paperSize: ContactSheetPaperSize;
  readonly objectKey: string | null;
  readonly byteSize: number | null;
  readonly pageCount: number | null;
  readonly competitionSlug: string;
  readonly reference: number;
  readonly referencePrefix: string | null;
  readonly referenceDigits: number | null;
};

const countByStatus = (items: ReadonlyArray<ContactSheet>, currentConfigHash: string) => {
  let pending = 0;
  let rendering = 0;
  let ready = 0;
  let stale = 0;
  let failed = 0;

  for (const item of items) {
    if (item.status === "pending") {
      pending += 1;
    } else if (item.status === "rendering") {
      rendering += 1;
    } else if (item.status === "ready") {
      ready += 1;

      if (item.config_hash !== currentConfigHash) {
        stale += 1;
      }
    } else {
      failed += 1;
    }
  }

  return { pending, rendering, ready, stale, failed };
};

export class ContactSheetsService extends Context.Service<
  ContactSheetsService,
  {
    readonly getCompetitionSummary: (
      caller: User,
      competitionId: string,
    ) => Effect.Effect<CompetitionContactSheetsSummary, CompetitionNotFound>;
    readonly generateForCompetition: (
      caller: User,
      competitionId: string,
      payload?: GenerateCompetitionContactSheetsPayload,
    ) => Effect.Effect<GenerateCompetitionContactSheetsResponse, CompetitionNotFound | PermissionDenied>;
    readonly listForParticipant: (
      caller: User,
      participantId: string,
    ) => Effect.Effect<ContactSheetList, ParticipantNotFound>;
    readonly getParticipantPreview: (
      caller: User,
      participantId: string,
    ) => Effect.Effect<ParticipantContactSheetPreview, ParticipantNotFound>;
    readonly generateForParticipant: (
      caller: User,
      participantId: string,
    ) => Effect.Effect<ContactSheet, ParticipantNotFound | PermissionDenied | ParticipantHasNoPhotos>;
    readonly getDownload: (
      caller: User,
      id: string,
    ) => Effect.Effect<ContactSheetDownload, ContactSheetNotFound | ContactSheetNotReady>;
    readonly listOwnForParticipant: (
      caller: LiveCaller["Service"],
      participantId: string,
    ) => Effect.Effect<ContactSheetList, ParticipantNotFound>;
    readonly getOwnDownload: (
      caller: LiveCaller["Service"],
      id: string,
    ) => Effect.Effect<ContactSheetDownload, ContactSheetNotFound | ContactSheetNotReady>;
    readonly processJob: (job: ContactSheetJob) => Effect.Effect<void>;
  }
>()("blikka/contactSheets/ContactSheetsService") {
  static readonly layer = Layer.effect(
    ContactSheetsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const storage = yield* Storage;
      const queue = yield* ContactSheetQueue;
      const renderer = yield* ContactSheetRenderer;
      const { authorize, selectAccessibleCompetitionIds } = yield* PermissionsService;
      const { listLiveTopics } = yield* TopicRepo;
      const { loadContactSheetSponsors, signContactSheetSponsors } = yield* SponsorRepo;

      const requireCompetitionAccess = Effect.fn("ContactSheetsService.requireCompetitionAccess")(function* (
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
                contactSheetConfig: competitions.contactSheetConfig,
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

      const requireParticipantAccess = Effect.fn("ContactSheetsService.requireParticipantAccess")(function* (
        caller: User,
        participantId: string,
        permission: "submissions:read" | "submissions:write",
      ) {
        const participant = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: participants.id,
                competitionId: participants.competitionId,
                organizationId: competitions.organizationId,
                submissionCount: participants.submissionCount,
                reference: participants.reference,
                classId: participants.classId,
                referencePrefix: competitions.referencePrefix,
                referenceDigits: competitions.referenceDigits,
                contactSheetConfig: competitions.contactSheetConfig,
              })
              .from(participants)
              .innerJoin(competitions, eq(competitions.id, participants.competitionId))
              .where(
                and(eq(participants.id, participantId), isNull(participants.deletedAt), isNull(competitions.deletedAt)),
              ),
          () => new ParticipantNotFound(),
        );

        yield* authorize(caller, permission, participant.organizationId).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new ParticipantNotFound())),
        );

        return participant;
      });

      const loadParticipantFrames = Effect.fn("ContactSheetsService.loadParticipantFrames")(function* (
        competitionId: string,
        participantId: string,
        classId: string | null,
      ) {
        const concurrency = yield* database.concurrency;

        const [allTopics, submittedRows, classRow] = yield* Effect.all(
          [
            listLiveTopics(competitionId),
            database.query((db) =>
              db
                .select({
                  topicId: submissions.topicId,
                  objectKey: photos.objectKey,
                })
                .from(submissions)
                .innerJoin(photos, eq(photos.id, submissions.photoId))
                .where(eq(submissions.participantId, participantId)),
            ),
            classId
              ? database.firstRow((db) =>
                  db
                    .select({
                      firstPosition: classes.firstPosition,
                      topicCount: classes.topicCount,
                    })
                    .from(classes)
                    .where(and(eq(classes.id, classId), isNull(classes.deletedAt))),
                )
              : Effect.undefined,
          ],
          { concurrency },
        );

        const scopedTopics = classRow
          ? allTopics.filter(
              (topic) =>
                topic.position >= classRow.firstPosition &&
                topic.position < classRow.firstPosition + classRow.topicCount,
            )
          : allTopics;

        const photoByTopic = new Map(submittedRows.map((row) => [row.topicId, row]));

        return yield* Effect.forEach(
          scopedTopics,
          (topic, index) =>
            Effect.gen(function* () {
              const submitted = photoByTopic.get(topic.id);

              const photoUrl = submitted
                ? yield* storage.presignGet({
                    key: submitted.objectKey,
                    expiresIn: CONTACT_SHEET_RENDER_URL_TTL_SECONDS,
                  })
                : null;

              return {
                position: index + 1,
                topicId: topic.id,
                topicName: topic.name,
                photoUrl,
              };
            }),
          { concurrency: 8 },
        );
      });

      const buildDownload = Effect.fn("ContactSheetsService.buildDownload")(function* (row: DownloadRow) {
        if (row.status !== "ready" || row.objectKey === null || row.byteSize === null || row.pageCount === null) {
          return yield* new ContactSheetNotReady();
        }

        const reference = formatReferenceNumber(
          { referencePrefix: row.referencePrefix, referenceDigits: row.referenceDigits },
          row.reference,
        );

        const filename = contactSheetFilename(row.competitionSlug, reference, row.paperSize);

        const url = yield* storage.presignGet({
          key: row.objectKey,
          contentType: "application/pdf",
          contentDisposition: `attachment; filename="${filename}"`,
          expiresIn: CONTACT_SHEET_DOWNLOAD_TTL_SECONDS,
        });

        return {
          url,
          filename,
          byte_size: row.byteSize,
          page_count: row.pageCount,
          expires_in: CONTACT_SHEET_DOWNLOAD_TTL_SECONDS,
        };
      });

      const getCompetitionSummary = Effect.fn("ContactSheetsService.getCompetitionSummary")(function* (
        caller: User,
        competitionId: string,
      ) {
        const competition = yield* requireCompetitionAccess(caller, competitionId, "submissions:read").pipe(
          Effect.catchTag("PermissionDenied", () => Effect.fail(new CompetitionNotFound())),
        );

        const config = resolveContactSheetConfig(competition.contactSheetConfig);
        const { rows: sponsorRows, sponsorFingerprint } = yield* loadContactSheetSponsors(competitionId);
        const currentConfigHash = configFingerprint(config, sponsorFingerprint);
        const concurrency = yield* database.concurrency;

        const [eligibleRows, items, signedSponsors] = yield* Effect.all(
          [
            database.query((db) =>
              db
                .select({ count: sql<number>`count(*)::int` })
                .from(participants)
                .where(
                  and(
                    eq(participants.competitionId, competitionId),
                    isNull(participants.deletedAt),
                    gt(participants.submissionCount, 0),
                  ),
                ),
            ),
            database.query((db) =>
              db
                .select(sheetColumns)
                .from(contactSheets)
                .innerJoin(participants, eq(participants.id, contactSheets.participantId))
                .where(and(eq(contactSheets.competitionId, competitionId), isNull(participants.deletedAt)))
                .orderBy(asc(participants.reference)),
            ),
            signContactSheetSponsors(sponsorRows),
          ],
          { concurrency },
        );

        const counts = countByStatus(items, currentConfigHash);

        return {
          competition_id: competitionId,
          config,
          config_hash: currentConfigHash,
          sponsors: signedSponsors,
          total_eligible: eligibleRows[0]?.count ?? 0,
          ...counts,
          items,
        };
      });

      const generateForCompetition = Effect.fn("ContactSheetsService.generateForCompetition")(function* (
        caller: User,
        competitionId: string,
        payload: GenerateCompetitionContactSheetsPayload = {},
      ) {
        const competition = yield* requireCompetitionAccess(caller, competitionId, "submissions:write");
        const config = resolveContactSheetConfig(competition.contactSheetConfig);
        const { sponsorFingerprint } = yield* loadContactSheetSponsors(competitionId);
        const currentConfigHash = configFingerprint(config, sponsorFingerprint);
        const onlyFailed = payload.only_failed ?? false;
        const onlyStale = payload.only_stale ?? false;
        const batchId = crypto.randomUUID();

        const targetParticipants = yield* database.query((db) =>
          db
            .select({ id: participants.id, submissionCount: participants.submissionCount })
            .from(participants)
            .where(
              and(
                eq(participants.competitionId, competitionId),
                isNull(participants.deletedAt),
                gt(participants.submissionCount, 0),
              ),
            )
            .orderBy(asc(participants.reference)),
        );

        if (targetParticipants.length === 0) {
          return { batch_id: batchId, config_hash: currentConfigHash, queued: 0 };
        }

        const existingSheets =
          onlyFailed || onlyStale
            ? yield* database.query((db) =>
                db
                  .select({
                    participantId: contactSheets.participantId,
                    status: contactSheets.status,
                    configHash: contactSheets.configHash,
                  })
                  .from(contactSheets)
                  .where(eq(contactSheets.competitionId, competitionId)),
              )
            : [];

        const existingByParticipant = new Map(existingSheets.map((row) => [row.participantId, row]));

        const eligible = targetParticipants.filter((participant) => {
          const existing = existingByParticipant.get(participant.id);

          if (onlyFailed) {
            return existing?.status === "failed";
          }

          if (onlyStale) {
            return !existing || existing.status !== "ready" || existing.configHash !== currentConfigHash;
          }

          return true;
        });

        if (eligible.length === 0) {
          return { batch_id: batchId, config_hash: currentConfigHash, queued: 0 };
        }

        const upsertedChunks = yield* Effect.forEach(
          Arr.chunksOf(eligible, UPSERT_CONTACT_SHEETS_CHUNK_SIZE),
          (chunk) =>
            database.query((db) =>
              db
                .insert(contactSheets)
                .values(
                  chunk.map((participant) => ({
                    competitionId,
                    participantId: participant.id,
                    paperSize: config.preset,
                    configHash: currentConfigHash,
                    configSnapshot: config,
                    status: "pending" as const,
                    batchId,
                    photoCount: participant.submissionCount,
                    error: null,
                  })),
                )
                .onConflictDoUpdate({
                  target: [contactSheets.participantId],
                  set: {
                    paperSize: config.preset,
                    configHash: currentConfigHash,
                    configSnapshot: config,
                    status: "pending",
                    batchId,
                    photoCount: sql`excluded.photo_count`,
                    error: null,
                    updatedAt: sql`now()`,
                  },
                })
                .returning({
                  id: contactSheets.id,
                  participantId: contactSheets.participantId,
                }),
            ),
          { concurrency: 1 },
        );

        const upserted = upsertedChunks.flat();

        const jobs: ReadonlyArray<ContactSheetJob> = upserted.map((row) => ({
          contact_sheet_id: row.id,
          competition_id: competitionId,
          participant_id: row.participantId,
          batch_id: batchId,
        }));

        yield* queue.enqueueBatch(jobs);

        return {
          batch_id: batchId,
          config_hash: currentConfigHash,
          queued: jobs.length,
        };
      });

      const listForParticipant = Effect.fn("ContactSheetsService.listForParticipant")(function* (
        caller: User,
        participantId: string,
      ) {
        yield* requireParticipantAccess(caller, participantId, "submissions:read").pipe(
          Effect.catchTag("PermissionDenied", () => Effect.fail(new ParticipantNotFound())),
        );

        const items = yield* database.query((db) =>
          db
            .select(sheetColumns)
            .from(contactSheets)
            .where(eq(contactSheets.participantId, participantId))
            .orderBy(desc(contactSheets.updatedAt)),
        );

        return { items };
      });

      const getParticipantPreview = Effect.fn("ContactSheetsService.getParticipantPreview")(function* (
        caller: User,
        participantId: string,
      ) {
        const participant = yield* requireParticipantAccess(caller, participantId, "submissions:read").pipe(
          Effect.catchTag("PermissionDenied", () => Effect.fail(new ParticipantNotFound())),
        );

        const frames = yield* loadParticipantFrames(participant.competitionId, participant.id, participant.classId);

        const reference = formatReferenceNumber(
          { referencePrefix: participant.referencePrefix, referenceDigits: participant.referenceDigits },
          participant.reference,
        );

        return {
          participant_id: participant.id,
          reference,
          frames: frames.map((frame) => ({
            position: frame.position,
            topic_id: frame.topicId,
            topic_name: frame.topicName,
            photo_url: frame.photoUrl,
          })),
        };
      });

      const generateForParticipant = Effect.fn("ContactSheetsService.generateForParticipant")(function* (
        caller: User,
        participantId: string,
      ) {
        const participant = yield* requireParticipantAccess(caller, participantId, "submissions:write");

        if (participant.submissionCount <= 0) {
          return yield* new ParticipantHasNoPhotos();
        }

        const config = resolveContactSheetConfig(participant.contactSheetConfig);
        const { sponsorFingerprint } = yield* loadContactSheetSponsors(participant.competitionId);
        const currentConfigHash = configFingerprint(config, sponsorFingerprint);

        const sheet = yield* database.returningOne((db) =>
          db
            .insert(contactSheets)
            .values({
              competitionId: participant.competitionId,
              participantId: participant.id,
              paperSize: config.preset,
              configHash: currentConfigHash,
              configSnapshot: config,
              status: "pending",
              batchId: null,
              photoCount: participant.submissionCount,
              error: null,
            })
            .onConflictDoUpdate({
              target: [contactSheets.participantId],
              set: {
                paperSize: config.preset,
                configHash: currentConfigHash,
                configSnapshot: config,
                status: "pending",
                batchId: null,
                photoCount: participant.submissionCount,
                error: null,
                updatedAt: sql`now()`,
              },
            })
            .returning(sheetColumns),
        );

        yield* queue.enqueueBatch([
          {
            contact_sheet_id: sheet.id,
            competition_id: participant.competitionId,
            participant_id: participant.id,
            batch_id: null,
          },
        ]);

        return sheet;
      });

      const getDownload = Effect.fn("ContactSheetsService.getDownload")(function* (caller: User, id: string) {
        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: contactSheets.id,
                status: contactSheets.status,
                paperSize: contactSheets.paperSize,
                objectKey: contactSheets.objectKey,
                byteSize: contactSheets.byteSize,
                pageCount: contactSheets.pageCount,
                competitionSlug: competitions.slug,
                reference: participants.reference,
                referencePrefix: competitions.referencePrefix,
                referenceDigits: competitions.referenceDigits,
              })
              .from(contactSheets)
              .innerJoin(participants, eq(participants.id, contactSheets.participantId))
              .innerJoin(competitions, eq(competitions.id, contactSheets.competitionId))
              .where(
                and(
                  eq(contactSheets.id, id),
                  inArray(contactSheets.competitionId, selectAccessibleCompetitionIds(caller, "submissions:read")),
                  isNull(participants.deletedAt),
                  isNull(competitions.deletedAt),
                ),
              ),
          () => new ContactSheetNotFound(),
        );

        return yield* buildDownload(row);
      });

      const listOwnForParticipant = Effect.fn("ContactSheetsService.listOwnForParticipant")(function* (
        caller: LiveCaller["Service"],
        participantId: string,
      ) {
        const ownership = yield* ownedParticipantsFilter(caller);

        if (!ownership) {
          return yield* new ParticipantNotFound();
        }

        yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: participants.id })
              .from(participants)
              .innerJoin(competitions, eq(competitions.id, participants.competitionId))
              .where(and(ownership, eq(participants.id, participantId), isNull(competitions.deletedAt))),
          () => new ParticipantNotFound(),
        );

        const items = yield* database.query((db) =>
          db
            .select(sheetColumns)
            .from(contactSheets)
            .where(eq(contactSheets.participantId, participantId))
            .orderBy(desc(contactSheets.updatedAt)),
        );

        return { items };
      });

      const getOwnDownload = Effect.fn("ContactSheetsService.getOwnDownload")(function* (
        caller: LiveCaller["Service"],
        id: string,
      ) {
        const ownership = yield* ownedParticipantsFilter(caller);

        if (!ownership) {
          return yield* new ContactSheetNotFound();
        }

        const row = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: contactSheets.id,
                status: contactSheets.status,
                paperSize: contactSheets.paperSize,
                objectKey: contactSheets.objectKey,
                byteSize: contactSheets.byteSize,
                pageCount: contactSheets.pageCount,
                competitionSlug: competitions.slug,
                reference: participants.reference,
                referencePrefix: competitions.referencePrefix,
                referenceDigits: competitions.referenceDigits,
              })
              .from(contactSheets)
              .innerJoin(participants, eq(participants.id, contactSheets.participantId))
              .innerJoin(competitions, eq(competitions.id, contactSheets.competitionId))
              .where(and(eq(contactSheets.id, id), ownership, isNull(competitions.deletedAt))),
          () => new ContactSheetNotFound(),
        );

        return yield* buildDownload(row);
      });

      const markFailed = Effect.fn("ContactSheetsService.markFailed")(function* (
        contactSheetId: string,
        message: string,
      ) {
        yield* database.query((db) =>
          db
            .update(contactSheets)
            .set({
              status: "failed",
              error: message.slice(0, 500),
              updatedAt: sql`now()`,
            })
            .where(eq(contactSheets.id, contactSheetId)),
        );
      });

      const processJob = Effect.fn("ContactSheetsService.processJob")(function* (job: ContactSheetJob) {
        const existing = yield* database.firstRow((db) =>
          db
            .select({
              id: contactSheets.id,
              configSnapshot: contactSheets.configSnapshot,
              configHash: contactSheets.configHash,
            })
            .from(contactSheets)
            .where(eq(contactSheets.id, job.contact_sheet_id)),
        );

        if (!existing) {
          return;
        }

        yield* database.query((db) =>
          db
            .update(contactSheets)
            .set({ status: "rendering", error: null, updatedAt: sql`now()` })
            .where(eq(contactSheets.id, job.contact_sheet_id)),
        );

        const participantRow = yield* database.firstRow((db) =>
          db
            .select({
              id: participants.id,
              reference: participants.reference,
              classId: participants.classId,
              referencePrefix: competitions.referencePrefix,
              referenceDigits: competitions.referenceDigits,
              contactSheetConfig: competitions.contactSheetConfig,
            })
            .from(participants)
            .innerJoin(competitions, eq(competitions.id, participants.competitionId))
            .where(
              and(
                eq(participants.id, job.participant_id),
                eq(participants.competitionId, job.competition_id),
                isNull(participants.deletedAt),
                isNull(competitions.deletedAt),
              ),
            ),
        );

        if (!participantRow) {
          yield* markFailed(job.contact_sheet_id, "Participant or competition no longer exists");

          return;
        }

        const config = resolveContactSheetConfig(existing.configSnapshot ?? participantRow.contactSheetConfig);
        const { rows: sponsorRows, sponsorFingerprint } = yield* loadContactSheetSponsors(job.competition_id);
        const hash = existing.configHash ?? configFingerprint(config, sponsorFingerprint);
        const frames = yield* loadParticipantFrames(job.competition_id, job.participant_id, participantRow.classId);
        const palette = PAPER_PALETTES[config.paper];

        const renderSponsors: Array<RenderSponsorInput> =
          config.sponsor_placement === "none"
            ? []
            : yield* Effect.forEach(
                sponsorRows,
                (row) =>
                  Effect.gen(function* () {
                    const useDark = palette.isDark && row.darkLogoKey !== null;
                    const key = useDark ? row.darkLogoKey! : (row.logoKey ?? row.darkLogoKey!);

                    const contentType = useDark
                      ? (row.darkLogoContentType ?? "image/png")
                      : (row.logoContentType ?? row.darkLogoContentType ?? "image/png");

                    const logoUrl = yield* storage.presignGet({
                      key,
                      expiresIn: CONTACT_SHEET_RENDER_URL_TTL_SECONDS,
                    });

                    return {
                      name: row.name,
                      logoUrl,
                      contentType,
                      needsLightPlate: palette.isDark && row.darkLogoKey === null,
                    };
                  }),
                { concurrency: 8 },
              );

        const formattedReference = formatReferenceNumber(
          {
            referencePrefix: participantRow.referencePrefix,
            referenceDigits: participantRow.referenceDigits,
          },
          participantRow.reference,
        );

        const layout = computeContactSheetLayout(
          config,
          frames.map((frame) => ({ position: frame.position, topicName: frame.topicName })),
          formattedReference,
          { sponsorCount: renderSponsors.length },
        );

        const objectKey = contactSheetObjectKey(
          job.competition_id,
          job.participant_id,
          config.preset,
          `${job.contact_sheet_id}-${hash}`,
        );

        const pdfUploadUrl = yield* storage.presignPut({
          key: objectKey,
          contentType: "application/pdf",
          expiresIn: CONTACT_SHEET_RENDER_URL_TTL_SECONDS,
        });

        const renderResult = yield* renderer
          .render({
            config,
            palette: {
              fill: palette.fill,
              mat: palette.mat,
              matBorder: palette.matBorder,
              caption: palette.caption,
              mutedCaption: palette.mutedCaption,
              reference: palette.reference,
            },
            reference: formattedReference,
            layout,
            frames: frames.map((frame) => ({
              position: frame.position,
              topicName: frame.topicName,
              photoUrl: frame.photoUrl,
            })),
            sponsors: renderSponsors,
            output: { pdfUploadUrl },
          })
          .pipe(
            Effect.matchEffect({
              onFailure: (error) => markFailed(job.contact_sheet_id, error.message).pipe(Effect.as(null)),
              onSuccess: (value) => Effect.succeed(value),
            }),
          );

        if (renderResult === null) {
          return;
        }

        yield* database.query((db) =>
          db
            .update(contactSheets)
            .set({
              status: "ready",
              paperSize: config.preset,
              configHash: hash,
              configSnapshot: config,
              objectKey,
              byteSize: renderResult.byteSize,
              photoCount: renderResult.renderedFrames,
              pageCount: renderResult.pageCount,
              error: null,
              generatedAt: sql`now()`,
              updatedAt: sql`now()`,
            })
            .where(eq(contactSheets.id, job.contact_sheet_id)),
        );
      });

      return ContactSheetsService.of({
        getCompetitionSummary,
        generateForCompetition,
        listForParticipant,
        getParticipantPreview,
        generateForParticipant,
        getDownload,
        listOwnForParticipant,
        getOwnDownload,
        processJob,
      });
    }),
  );
}
