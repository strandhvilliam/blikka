import { isNull, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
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

export const rounds = pgTable(
  "rounds",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    name: text().notNull(),
    target: text().$type<"photo" | "series">().notNull().default("photo"),
    splitBy: text().$type<"none" | "topic" | "class" | "division">().notNull().default("none"),
    voters: text().$type<"jury" | "participants">().notNull(),
    method: text().$type<"pick" | "rating">().notNull(),
    maxVotes: integer(),
    favorite: boolean().notNull().default(false),
    scale: integer(),
    topicId: uuid().references(() => topics.id),
    classId: uuid().references(() => classes.id),
    divisionId: uuid().references(() => divisions.id),
    sourceRoundId: uuid().references((): AnyPgColumn => rounds.id),
    entryIds: uuid().array(),
    opensAt: timestamptz(),
    closesAt: timestamptz(),
    ...softDeletable(),
  },
  (table) => [
    index("rounds_competition_id_idx").on(table.competitionId),
    index("rounds_topic_id_idx").on(table.topicId),
    index("rounds_class_id_idx").on(table.classId),
    index("rounds_division_id_idx").on(table.divisionId),
    index("rounds_source_round_id_idx").on(table.sourceRoundId),
    check("rounds_target_check", sql`${table.target} in ('photo', 'series')`),
    check("rounds_split_by_check", sql`${table.splitBy} in ('none', 'topic', 'class', 'division')`),
    check(
      "rounds_target_topic_check",
      sql`${table.target} = 'photo' or (${table.splitBy} <> 'topic' and ${table.topicId} is null)`,
    ),
    check(
      "rounds_split_filter_check",
      sql`not (${table.splitBy} = 'topic' and ${table.topicId} is not null)
        and not (${table.splitBy} = 'class' and ${table.classId} is not null)
        and not (${table.splitBy} = 'division' and ${table.divisionId} is not null)`,
    ),
    check(
      "rounds_source_check",
      sql`(${table.sourceRoundId} is null and ${table.entryIds} is null)
        or (${table.sourceRoundId} is not null and ${table.entryIds} is not null and cardinality(${table.entryIds}) >= 1 and ${table.splitBy} = 'none' and ${table.topicId} is null and ${table.classId} is null and ${table.divisionId} is null)`,
    ),
    check(
      "rounds_method_check",
      sql`(${table.method} = 'pick' and ${table.maxVotes} between 1 and 100 and ${table.scale} is null)
        or (${table.method} = 'rating' and ${table.scale} in (5, 10) and ${table.maxVotes} is null)`,
    ),
    check("rounds_voters_check", sql`${table.voters} in ('jury', 'participants')`),
    check(
      "rounds_window_check",
      sql`${table.closesAt} is null or (${table.opensAt} is not null and ${table.closesAt} > ${table.opensAt})`,
    ),
  ],
);

export const jurors = pgTable(
  "jurors",
  {
    id: idColumn(),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    name: text().notNull(),
    email: text().notNull(),
    note: text(),
    tokenHash: text().unique(),
    expiresAt: timestamptz(),
    revokedAt: timestamptz(),
    ...timestamps(),
  },
  (table) => [
    index("jurors_competition_id_idx").on(table.competitionId),
    uniqueIndex("jurors_competition_id_email_unique")
      .on(table.competitionId, table.email)
      .where(isNull(table.revokedAt)),
    check("jurors_token_check", sql`${table.revokedAt} is null or ${table.tokenHash} is null`),
  ],
);

export const ballots = pgTable(
  "ballots",
  {
    id: idColumn(),
    roundId: uuid()
      .notNull()
      .references(() => rounds.id),
    jurorId: uuid().references(() => jurors.id),
    participantId: uuid().references(() => participants.id),
    topicId: uuid().references(() => topics.id),
    classId: uuid().references(() => classes.id),
    divisionId: uuid().references(() => divisions.id),
    submittedAt: timestamptz(),
    revokedAt: timestamptz(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    check(
      "ballots_voter_check",
      sql`(${table.jurorId} is not null and ${table.participantId} is null)
        or (${table.jurorId} is null and ${table.participantId} is not null)`,
    ),
    check(
      "ballots_slice_check",
      sql`(case when ${table.topicId} is not null then 1 else 0 end
        + case when ${table.classId} is not null then 1 else 0 end
        + case when ${table.divisionId} is not null then 1 else 0 end) <= 1`,
    ),
    index("ballots_round_id_idx").on(table.roundId),
    index("ballots_juror_id_idx").on(table.jurorId),
    index("ballots_participant_id_idx").on(table.participantId),
    uniqueIndex("ballots_juror_slice_unique")
      .on(
        table.roundId,
        table.jurorId,
        sql`coalesce(${table.topicId}, ${table.classId}, ${table.divisionId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      )
      .where(sql`${table.jurorId} is not null and ${table.revokedAt} is null`),
    uniqueIndex("ballots_participant_slice_unique")
      .on(
        table.roundId,
        table.participantId,
        sql`coalesce(${table.topicId}, ${table.classId}, ${table.divisionId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      )
      .where(sql`${table.participantId} is not null`),
  ],
);

export const votes = pgTable(
  "votes",
  {
    id: idColumn(),
    ballotId: uuid()
      .notNull()
      .references(() => ballots.id),
    submissionId: uuid().references(() => submissions.id),
    participantId: uuid().references(() => participants.id),
    value: smallint().notNull(),
    favorite: boolean().notNull().default(false),
    note: text(),
    ...timestamps(),
  },
  (table) => [
    check(
      "votes_target_check",
      sql`(${table.submissionId} is not null and ${table.participantId} is null)
        or (${table.submissionId} is null and ${table.participantId} is not null)`,
    ),
    index("votes_ballot_id_idx").on(table.ballotId),
    index("votes_submission_id_idx").on(table.submissionId),
    index("votes_participant_id_idx").on(table.participantId),
    uniqueIndex("votes_ballot_submission_unique")
      .on(table.ballotId, table.submissionId)
      .where(sql`${table.submissionId} is not null`),
    uniqueIndex("votes_ballot_participant_unique")
      .on(table.ballotId, table.participantId)
      .where(sql`${table.participantId} is not null`),
    uniqueIndex("votes_one_favorite")
      .on(table.ballotId)
      .where(sql`${table.favorite}`),
  ],
);
