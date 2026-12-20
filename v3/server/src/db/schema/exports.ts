import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { idColumn, timestamps, timestamptz } from "../columns.ts";
import { user } from "./auth.ts";
import { competitions } from "./competitions.ts";

const pgTable = snakeCase.table;

export type ExportScope = "all" | "class" | "topic" | "round" | "participant";

export type ExportLayout = "by_participant" | "by_topic";

export const exports = pgTable(
  "exports",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    createdBy: uuid().references(() => user.id, { onDelete: "set null" }),
    tokenHash: text().unique(),
    scope: text().$type<ExportScope>().notNull().default("all"),
    scopeId: uuid(),
    layout: text().$type<ExportLayout>().notNull().default("by_participant"),
    anonymize: boolean().notNull().default(false),
    includeContactSheets: boolean().notNull().default(false),
    includeMetadataCsv: boolean().notNull().default(true),
    totalFiles: integer().notNull().default(0),
    totalBytes: bigint({ mode: "number" }).notNull().default(0),
    pageCount: integer().notNull().default(0),
    pageSize: integer().notNull().default(200),
    expiresAt: timestamptz().notNull(),
    revokedAt: timestamptz(),
    lastAccessedAt: timestamptz(),
    ...timestamps(),
  },
  (table) => [
    index("exports_competition_id_idx").on(table.competitionId),
    check("exports_scope_check", sql`${table.scope} in ('all', 'class', 'topic', 'round', 'participant')`),
    check(
      "exports_scope_id_check",
      sql`(${table.scope} = 'all' and ${table.scopeId} is null) or (${table.scope} <> 'all' and ${table.scopeId} is not null)`,
    ),
    check("exports_layout_check", sql`${table.layout} in ('by_participant', 'by_topic')`),
    check("exports_token_check", sql`${table.revokedAt} is null or ${table.tokenHash} is null`),
    check(
      "exports_counts_check",
      sql`${table.totalFiles} >= 0 and ${table.totalBytes} >= 0 and ${table.pageCount} >= 0 and ${table.pageSize} >= 1`,
    ),
  ],
);
