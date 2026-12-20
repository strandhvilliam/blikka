import type { ContactSheetConfig, ContactSheetPreset } from "@blikka/photos/contactSheet";
import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, snakeCase, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { idColumn, timestamps, timestamptz } from "../columns.ts";
import { competitions } from "./competitions.ts";
import { participants } from "./participants.ts";

const pgTable = snakeCase.table;

export type ContactSheetPaperSize = ContactSheetPreset;

export type ContactSheetStatus = "pending" | "rendering" | "ready" | "failed";

export const contactSheets = pgTable(
  "contact_sheets",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    participantId: uuid()
      .notNull()
      .references(() => participants.id),
    paperSize: text().$type<ContactSheetPaperSize>().notNull().default("classic"),
    configHash: text(),
    configSnapshot: jsonb().$type<ContactSheetConfig | null>(),
    status: text().$type<ContactSheetStatus>().notNull().default("pending"),
    batchId: uuid(),
    objectKey: text(),
    byteSize: integer(),
    photoCount: integer().notNull().default(0),
    pageCount: integer(),
    error: text(),
    generatedAt: timestamptz(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("contact_sheets_participant_unique").on(table.participantId),
    index("contact_sheets_competition_id_idx").on(table.competitionId),
    index("contact_sheets_competition_status_idx").on(table.competitionId, table.status),
    check(
      "contact_sheets_paper_size_check",
      sql`${table.paperSize} in ('classic', 'a3', '305x425', 'a4', 'editorial_4x5', 'landscape_3x2', 'square_1x1', 'wide_16x9', 'custom')`,
    ),
    check("contact_sheets_status_check", sql`${table.status} in ('pending', 'rendering', 'ready', 'failed')`),
    check("contact_sheets_byte_size_check", sql`${table.byteSize} is null or ${table.byteSize} > 0`),
    check("contact_sheets_photo_count_check", sql`${table.photoCount} >= 0`),
    check("contact_sheets_page_count_check", sql`${table.pageCount} is null or ${table.pageCount} >= 1`),
  ],
);
