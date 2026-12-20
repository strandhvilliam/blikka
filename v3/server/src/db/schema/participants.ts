import type {
  PhotoExif,
  ValidationFindingCode,
  ValidationFindingDetails,
  ValidationOutcome,
  ValidationRuleKey,
  ValidationSeverity,
  ValidationStatus,
} from "@blikka/photos/validate";
import { isNull, sql } from "drizzle-orm";
import { check, index, integer, jsonb, snakeCase, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAtColumn, idColumn, softDeletable, timestamps, timestamptz } from "../columns.ts";
import { user } from "./auth.ts";
import { classes, competitions, divisions, topics } from "./competitions.ts";
import { organizationTermsVersions } from "./organizations.ts";

export type { PhotoExif };

const pgTable = snakeCase.table;

export const participants = pgTable(
  "participants",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    userId: uuid().references(() => user.id, { onDelete: "set null" }),
    classId: uuid().references(() => classes.id),
    divisionId: uuid().references(() => divisions.id),
    firstName: text().notNull(),
    // Empty for a row backfilled from a single name with no space.
    lastName: text().notNull(),
    email: text().notNull(),
    guestTokenHash: text(),
    reference: integer().notNull(),
    // Whether the participant registered themselves or an organizer added them in advance.
    source: text().$type<"self" | "organizer">().notNull().default("self"),
    // Null while an organizer has added them in advance and they haven't registered yet.
    registeredAt: timestamptz(),
    // When they accepted the event's terms, which registering requires. Null on a row added in advance.
    termsAcceptedAt: timestamptz(),
    // Exact immutable organizer terms version accepted at registration; null if org had no custom terms or added in advance.
    organizerTermsVersionId: uuid().references(() => organizationTermsVersions.id, { onDelete: "set null" }),
    // Blikka platform terms version accepted at registration; null on rows made before version tracking or added in advance.
    platformTermsVersion: text(),
    // Written by recordProgress, so the list can filter, count and sort by status in SQL.
    submissionCount: integer().notNull().default(0),
    lastSubmittedAt: timestamptz(),
    finishesAt: timestamptz(),
    // Written by ValidationsService so organizer lists can filter and count flagged/unverified entries in SQL.
    validationStatus: text().$type<ValidationStatus>().notNull().default("none"),
    validationFlagCount: integer().notNull().default(0),
    // Internal organizer note, never returned on participant-facing live/portal endpoints.
    note: text().notNull().default(""),
    noteUpdatedAt: timestamptz(),
    noteUpdatedBy: uuid().references(() => user.id, { onDelete: "set null" }),
    ...softDeletable(),
  },
  (table) => [
    check("participants_source_check", sql`${table.source} in ('self', 'organizer')`),
    check(
      "participants_validation_status_check",
      sql`${table.validationStatus} in ('none', 'passed', 'unverified', 'flagged')`,
    ),
    check("participants_validation_flag_count_check", sql`${table.validationFlagCount} >= 0`),
    uniqueIndex("participants_competition_id_reference_unique")
      .on(table.competitionId, table.reference)
      .where(isNull(table.deletedAt)),
    // Not partial: the next reference counts deleted participants too.
    index("participants_competition_id_reference_idx").on(table.competitionId, table.reference),
    uniqueIndex("participants_competition_id_email_unique")
      .on(table.competitionId, table.email)
      .where(isNull(table.deletedAt)),
    uniqueIndex("participants_competition_id_user_id_unique")
      .on(table.competitionId, table.userId)
      .where(sql`${table.userId} is not null and ${table.deletedAt} is null`),
    uniqueIndex("participants_guest_token_hash_unique")
      .on(table.guestTokenHash)
      .where(sql`${table.guestTokenHash} is not null`),
    index("participants_user_id_idx").on(table.userId),
    index("participants_email_idx").on(table.email),
    index("participants_class_id_idx").on(table.classId),
    index("participants_division_id_idx").on(table.divisionId),
    index("participants_organizer_terms_version_id_idx").on(table.organizerTermsVersionId),
  ],
);

export const photos = pgTable(
  "photos",
  {
    id: idColumn(),
    participantId: uuid()
      .notNull()
      .references(() => participants.id),
    objectKey: text().notNull().unique(),
    contentType: text().notNull(),
    byteSize: integer().notNull(),
    etag: text().notNull(),
    headerHash: text(),
    exif: jsonb().$type<PhotoExif | null>(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    index("photos_participant_id_idx").on(table.participantId),
    check("photos_byte_size_check", sql`${table.byteSize} > 0`),
  ],
);

export const submissions = pgTable(
  "submissions",
  {
    id: idColumn(),
    participantId: uuid()
      .notNull()
      .references(() => participants.id),
    topicId: uuid()
      .notNull()
      .references(() => topics.id),
    photoId: uuid().references(() => photos.id),
    ...timestamps(),
  },
  (table) => [
    unique("submissions_participant_id_topic_id_unique").on(table.participantId, table.topicId),
    index("submissions_topic_id_idx").on(table.topicId),
    index("submissions_photo_id_idx").on(table.photoId),
  ],
);

export const validationFindings = pgTable(
  "validation_findings",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    participantId: uuid()
      .notNull()
      .references(() => participants.id),
    rule: text().$type<ValidationRuleKey>().notNull(),
    code: text().$type<ValidationFindingCode>().notNull(),
    severity: text().$type<ValidationSeverity>().notNull(),
    outcome: text().$type<ValidationOutcome>().notNull(),
    topicIds: jsonb().$type<ReadonlyArray<string>>().notNull().default([]),
    photoIds: jsonb().$type<ReadonlyArray<string>>().notNull().default([]),
    details: jsonb().$type<ValidationFindingDetails>().notNull(),
    overruledAt: timestamptz(),
    overruledBy: uuid().references(() => user.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (table) => [
    index("validation_findings_participant_id_idx").on(table.participantId),
    index("validation_findings_competition_id_idx").on(table.competitionId),
    check("validation_findings_severity_check", sql`${table.severity} in ('warning', 'error')`),
    check("validation_findings_outcome_check", sql`${table.outcome} in ('failed', 'not_run')`),
  ],
);
