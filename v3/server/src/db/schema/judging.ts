import { isNull, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  primaryKey,
  smallint,
  snakeCase,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAtColumn, idColumn, softDeletable, timestamps, timestamptz } from "../columns.ts";
import { classes, competitions, divisions, topics } from "./competitions.ts";
import { participants, submissions } from "./participants.ts";

const pgTable = snakeCase.table;

export const jurors = pgTable(
  "jurors",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    name: text().notNull(),
    email: text(),
    tokenHash: text().unique(),
    invitedAt: timestamptz(),
    lastSeenAt: timestamptz(),
    revokedAt: timestamptz(),
    ...timestamps(),
  },
  (table) => [
    index("jurors_competition_id_idx").on(table.competitionId),
    uniqueIndex("jurors_competition_id_email_unique")
      .on(table.competitionId, table.email)
      .where(sql`${table.email} is not null and ${table.revokedAt} is null`),
    check("jurors_token_check", sql`${table.revokedAt} is null or ${table.tokenHash} is null`),
  ],
);

export const rounds = pgTable(
  "rounds",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    name: text().notNull(),
    position: integer().notNull().default(1),
    voters: text().$type<"jury" | "participants">().notNull(),
    status: text().$type<"draft" | "open" | "closed">().notNull().default("draft"),
    target: text().$type<"photo" | "series">().notNull().default("photo"),
    scope: text().$type<"all" | "topic" | "class" | "custom">().notNull().default("all"),
    topicId: uuid().references(() => topics.id),
    classId: uuid().references(() => classes.id),
    divisionId: uuid().references(() => divisions.id),
    sourceRoundId: uuid().references((): AnyPgColumn => rounds.id),
    shortlistSize: integer().notNull().default(1),
    ranking: text().$type<"none" | "favorite" | "ranked">().notNull().default("none"),
    openedAt: timestamptz(),
    closesAt: timestamptz(),
    closedAt: timestamptz(),
    ...softDeletable(),
  },
  (table) => [
    index("rounds_competition_id_idx").on(table.competitionId),
    index("rounds_topic_id_idx").on(table.topicId),
    index("rounds_class_id_idx").on(table.classId),
    index("rounds_division_id_idx").on(table.divisionId),
    index("rounds_source_round_id_idx").on(table.sourceRoundId),
    check("rounds_position_check", sql`${table.position} >= 1`),
    check("rounds_voters_check", sql`${table.voters} in ('jury', 'participants')`),
    check("rounds_status_check", sql`${table.status} in ('draft', 'open', 'closed')`),
    check("rounds_target_check", sql`${table.target} in ('photo', 'series')`),
    check("rounds_scope_check", sql`${table.scope} in ('all', 'topic', 'class', 'custom')`),
    check(
      "rounds_scope_refs_check",
      sql`(${table.scope} = 'topic' and ${table.topicId} is not null and ${table.classId} is null and ${table.target} = 'photo')
        or (${table.scope} = 'class' and ${table.classId} is not null and ${table.topicId} is null and ${table.target} = 'series')
        or (${table.scope} in ('all', 'custom') and ${table.topicId} is null and ${table.classId} is null)`,
    ),
    check(
      "rounds_shortlist_check",
      sql`${table.shortlistSize} between 1 and 100 and ${table.ranking} in ('none', 'favorite', 'ranked') and (${table.shortlistSize} > 1 or ${table.ranking} = 'none')`,
    ),
  ],
);

export const roundJurors = pgTable(
  "round_jurors",
  {
    roundId: uuid()
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    jurorId: uuid()
      .notNull()
      .references(() => jurors.id, { onDelete: "cascade" }),
    assignedAt: createdAtColumn(),
  },
  (table) => [
    primaryKey({ columns: [table.roundId, table.jurorId] }),
    index("round_jurors_juror_id_idx").on(table.jurorId),
  ],
);

export const roundEntries = pgTable(
  "round_entries",
  {
    id: idColumn(),
    roundId: uuid()
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    participantId: uuid()
      .notNull()
      .references(() => participants.id),
    submissionId: uuid().references(() => submissions.id),
    entryNumber: integer().notNull(),
    position: integer().notNull(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    index("round_entries_round_id_position_idx").on(table.roundId, table.position),
    index("round_entries_participant_id_idx").on(table.participantId),
    index("round_entries_submission_id_idx").on(table.submissionId),
    uniqueIndex("round_entries_round_id_entry_number_unique").on(table.roundId, table.entryNumber),
    uniqueIndex("round_entries_round_submission_unique")
      .on(table.roundId, table.submissionId)
      .where(sql`${table.submissionId} is not null`),
    uniqueIndex("round_entries_round_participant_unique")
      .on(table.roundId, table.participantId)
      .where(isNull(table.submissionId)),
    check("round_entries_numbers_check", sql`${table.entryNumber} >= 1 and ${table.position} >= 1`),
  ],
);

export const ballots = pgTable(
  "ballots",
  {
    id: idColumn(),
    roundId: uuid()
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    jurorId: uuid().references(() => jurors.id),
    participantId: uuid().references(() => participants.id),
    submittedAt: timestamptz(),
    ...timestamps(),
  },
  (table) => [
    check(
      "ballots_voter_check",
      sql`(${table.jurorId} is not null and ${table.participantId} is null)
        or (${table.jurorId} is null and ${table.participantId} is not null)`,
    ),
    index("ballots_round_id_idx").on(table.roundId),
    index("ballots_juror_id_idx").on(table.jurorId),
    index("ballots_participant_id_idx").on(table.participantId),
    uniqueIndex("ballots_round_juror_unique")
      .on(table.roundId, table.jurorId)
      .where(sql`${table.jurorId} is not null`),
    uniqueIndex("ballots_round_participant_unique")
      .on(table.roundId, table.participantId)
      .where(sql`${table.participantId} is not null`),
  ],
);

export const votes = pgTable(
  "votes",
  {
    id: idColumn(),
    ballotId: uuid()
      .notNull()
      .references(() => ballots.id, { onDelete: "cascade" }),
    entryId: uuid()
      .notNull()
      .references(() => roundEntries.id, { onDelete: "cascade" }),
    rank: smallint(),
    note: text(),
    ...timestamps(),
  },
  (table) => [
    check("votes_rank_check", sql`${table.rank} is null or ${table.rank} >= 1`),
    index("votes_ballot_id_idx").on(table.ballotId),
    index("votes_entry_id_idx").on(table.entryId),
    uniqueIndex("votes_ballot_entry_unique").on(table.ballotId, table.entryId),
    uniqueIndex("votes_ballot_rank_unique")
      .on(table.ballotId, table.rank)
      .where(sql`${table.rank} is not null`),
  ],
);

export const ballotStars = pgTable(
  "ballot_stars",
  {
    ballotId: uuid()
      .notNull()
      .references(() => ballots.id, { onDelete: "cascade" }),
    entryId: uuid()
      .notNull()
      .references(() => roundEntries.id, { onDelete: "cascade" }),
    stars: smallint().notNull(),
    updatedAt: timestamptz()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    primaryKey({ columns: [table.ballotId, table.entryId] }),
    index("ballot_stars_entry_id_idx").on(table.entryId),
    check("ballot_stars_range_check", sql`${table.stars} between 1 and 5`),
  ],
);
