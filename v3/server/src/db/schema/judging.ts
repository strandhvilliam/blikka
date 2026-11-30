import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  smallint,
  snakeCase,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAtColumn, idColumn, softDeletable, timestamps, timestamptz } from "../columns.ts";
import { classes, competitions, divisions, topics } from "./competitions.ts";
import { participants, submissions } from "./participants.ts";

const pgTable = snakeCase.table;

export const judgingRounds = pgTable(
  "judging_rounds",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    name: text().notNull(),
    method: text().$type<"pick" | "rating">().notNull(),
    maxVotes: integer(),
    favorite: boolean().notNull().default(false),
    scale: integer(),
    voters: text().$type<"jury" | "participants">().notNull(),
    topicId: uuid().references(() => topics.id),
    classId: uuid().references(() => classes.id),
    divisionId: uuid().references(() => divisions.id),
    sourceRoundId: uuid().references((): AnyPgColumn => judgingRounds.id),
    opensAt: timestamptz(),
    closesAt: timestamptz(),
    ...softDeletable(),
  },
  (table) => [
    index("judging_rounds_competition_id_idx").on(table.competitionId),
    index("judging_rounds_topic_id_idx").on(table.topicId),
    index("judging_rounds_class_id_idx").on(table.classId),
    index("judging_rounds_division_id_idx").on(table.divisionId),
    index("judging_rounds_source_round_id_idx").on(table.sourceRoundId),
    check(
      "judging_rounds_method_check",
      sql`(${table.method} = 'pick' and ${table.maxVotes} between 1 and 100 and ${table.scale} is null) or (${table.method} = 'rating' and ${table.scale} in (5, 10) and ${table.maxVotes} is null and not ${table.favorite})`,
    ),
    check("judging_rounds_voters_check", sql`${table.voters} in ('jury', 'participants')`),
    check(
      "judging_rounds_window_check",
      sql`${table.closesAt} is null or (${table.opensAt} is not null and ${table.closesAt} > ${table.opensAt})`,
    ),
  ],
);

export const judgingEntries = pgTable(
  "judging_entries",
  {
    roundId: uuid()
      .notNull()
      .references(() => judgingRounds.id),
    submissionId: uuid()
      .notNull()
      .references(() => submissions.id),
    // Frozen per round when the pool is created, so removing a participant never shifts entry numbers.
    number: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.roundId, table.submissionId] }),
    uniqueIndex("judging_entries_round_id_number_unique").on(table.roundId, table.number),
    check("judging_entries_number_check", sql`${table.number} >= 1`),
    index("judging_entries_submission_id_idx").on(table.submissionId),
  ],
);

export const judgingVoters = pgTable(
  "judging_voters",
  {
    id: idColumn(),
    roundId: uuid()
      .notNull()
      .references(() => judgingRounds.id),
    participantId: uuid().references(() => participants.id),
    // Null for participant voters, whose live name and email come from participants.
    name: text(),
    email: text(),
    tokenHash: text().unique(),
    submittedAt: timestamptz(),
    revokedAt: timestamptz(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    unique("judging_voters_round_id_id_unique").on(table.roundId, table.id),
    check(
      "judging_voters_kind_check",
      sql`(${table.participantId} is not null and ${table.tokenHash} is null) or (${table.participantId} is null and ${table.name} is not null and ${table.email} is not null)`,
    ),
    index("judging_voters_round_id_idx").on(table.roundId),
    uniqueIndex("judging_voters_round_id_participant_id_unique").on(table.roundId, table.participantId),
    uniqueIndex("judging_voters_round_id_email_unique")
      .on(table.roundId, table.email)
      .where(sql`${table.participantId} is null and ${table.revokedAt} is null`),
  ],
);

export const judgingVotes = pgTable(
  "judging_votes",
  {
    roundId: uuid()
      .notNull()
      .references(() => judgingRounds.id),
    voterId: uuid()
      .notNull()
      .references(() => judgingVoters.id),
    submissionId: uuid()
      .notNull()
      .references(() => submissions.id),
    value: smallint().notNull(),
    favorite: boolean().notNull().default(false),
    note: text(),
    ...timestamps(),
  },
  (table) => [
    primaryKey({ columns: [table.voterId, table.submissionId] }),
    foreignKey({
      columns: [table.roundId, table.voterId],
      foreignColumns: [judgingVoters.roundId, judgingVoters.id],
      name: "judging_votes_round_voter_fk",
    }),
    foreignKey({
      columns: [table.roundId, table.submissionId],
      foreignColumns: [judgingEntries.roundId, judgingEntries.submissionId],
      name: "judging_votes_round_entry_fk",
    }),
    index("judging_votes_round_id_idx").on(table.roundId),
    index("judging_votes_submission_id_idx").on(table.submissionId),
    uniqueIndex("judging_votes_one_favorite")
      .on(table.voterId)
      .where(sql`${table.favorite}`),
  ],
);
