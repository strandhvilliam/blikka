import type { ContactSheetConfig } from "@blikka/photos/contactSheet";
import type { ValidationRule } from "@blikka/photos/validate";
import { gt, isNull, sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, snakeCase, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { DivisionIcon } from "../../divisions/schemas.ts";
import { idColumn, softDeletable, timestamps, timestamptz } from "../columns.ts";
import { organizations } from "./organizations.ts";
import { sponsors } from "./sponsors.ts";

const pgTable = snakeCase.table;

export const competitions = pgTable(
  "competitions",
  {
    id: idColumn(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id),
    slug: text().notNull(),
    name: text().notNull(),
    description: text().notNull().default(""),
    timeZone: text().notNull().default("Europe/Stockholm"),
    publishedAt: timestamptz(),
    opensAt: timestamptz(),
    closesAt: timestamptz(),
    topicsInSequence: boolean().notNull().default(false),
    minutesPerTopic: integer(),
    referencePrefix: text(),
    referenceDigits: integer(),
    referenceMode: text().$type<"assigned" | "typed">().notNull().default("assigned"),
    validationRules: jsonb().$type<ReadonlyArray<ValidationRule>>().notNull().default([]),
    contactSheetConfig: jsonb().$type<ContactSheetConfig | null>(),
    ...softDeletable(),
  },
  (table) => [
    uniqueIndex("competitions_slug_unique").on(table.slug).where(isNull(table.deletedAt)),
    index("competitions_organization_id_idx").on(table.organizationId),
    check("competitions_window_check", gt(table.closesAt, table.opensAt)),
    check(
      "competitions_minutes_per_topic_check",
      sql`${table.minutesPerTopic} is null or (${table.topicsInSequence} and ${table.minutesPerTopic} between 1 and 1440)`,
    ),
    check("competitions_reference_prefix_check", sql`${table.referencePrefix} ~ '^[A-Z]{1,5}$'`),
    check("competitions_reference_digits_check", sql`${table.referenceDigits} in (3, 4, 5)`),
    check("competitions_reference_mode_check", sql`${table.referenceMode} in ('assigned', 'typed')`),
  ],
);

export const topics = pgTable(
  "topics",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    sponsorId: uuid().references(() => sponsors.id),
    name: text().notNull(),
    position: integer().notNull(),
    opensAt: timestamptz(),
    closesAt: timestamptz(),
    ...softDeletable(),
  },
  (table) => [
    index("topics_competition_id_idx").on(table.competitionId),
    index("topics_sponsor_id_idx").on(table.sponsorId),
    check("topics_window_check", gt(table.closesAt, table.opensAt)),
    check("topics_position_check", sql`${table.position} >= 1`),
  ],
);

export const classes = pgTable(
  "classes",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    name: text().notNull(),
    description: text().notNull().default(""),
    firstPosition: integer().notNull(),
    topicCount: integer().notNull(),
    ...softDeletable(),
  },
  (table) => [
    index("classes_competition_id_idx").on(table.competitionId),
    check("classes_range_check", sql`${table.firstPosition} >= 1 and ${table.topicCount} >= 1`),
  ],
);

export const divisions = pgTable(
  "divisions",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    name: text().notNull(),
    icon: text().$type<DivisionIcon>().notNull().default("camera"),
    ...softDeletable(),
  },
  (table) => [index("divisions_competition_id_idx").on(table.competitionId)],
);

export const competitionSponsors = pgTable(
  "competition_sponsors",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    sponsorId: uuid()
      .notNull()
      .references(() => sponsors.id),
    position: integer().notNull(),
    label: text().notNull().default(""),
    featured: boolean().notNull().default(false),
    showOnWelcome: boolean().notNull().default(true),
    showOnFinished: boolean().notNull().default(true),
    showOnPortal: boolean().notNull().default(true),
    showOnContactSheet: boolean().notNull().default(true),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("competition_sponsors_comp_sponsor_unique").on(table.competitionId, table.sponsorId),
    index("competition_sponsors_sponsor_id_idx").on(table.sponsorId),
    check("competition_sponsors_position_check", sql`${table.position} >= 1`),
  ],
);
