import { gt, isNull, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  platformRole: text().notNull().default("user"),
  // When they agreed to Blikka's terms and privacy policy by signing up; null for accounts made before this.
  termsAcceptedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp()
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`),
});

export const session = pgTable(
  "session",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    expiresAt: timestamp().notNull(),
    token: text().notNull().unique(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
    ipAddress: text(),
    userAgent: text(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp(),
    refreshTokenExpiresAt: timestamp(),
    scope: text(),
    password: text(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (table) => [index("account_user_id_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const otpSends = pgTable("otp_sends", {
  email: text().primaryKey(),
  count: integer().notNull(),
  windowStart: timestamp().notNull(),
});

export const organizations = pgTable("organizations", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text().notNull(),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp()
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`),
  deletedAt: timestamp(),
});

export const organizationMembers = pgTable(
  "organization_members",
  {
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id),
    userId: uuid()
      .notNull()
      .references(() => user.id),
    role: text().$type<"owner" | "admin">().notNull().default("admin"),
    createdAt: timestamp().notNull().defaultNow(),
    deletedAt: timestamp(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.userId] }),
    index("organization_members_user_id_idx").on(table.userId),
    uniqueIndex("organization_members_one_owner")
      .on(table.organizationId)
      .where(sql`${table.role} = 'owner' and ${table.deletedAt} is null`),
  ],
);

export const organizationInvitations = pgTable(
  "organization_invitations",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id),
    email: text().notNull(),
    invitedBy: uuid()
      .notNull()
      .references(() => user.id),
    expiresAt: timestamp().notNull(),
    acceptedAt: timestamp(),
    revokedAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("organization_invitations_open_unique")
      .on(table.organizationId, table.email)
      .where(sql`${table.acceptedAt} is null and ${table.revokedAt} is null`),
    index("organization_invitations_email_idx").on(table.email),
  ],
);

export const competitions = pgTable(
  "competitions",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id),
    slug: text().notNull().unique(),
    name: text().notNull(),
    description: text().notNull().default(""),
    timeZone: text().notNull().default("Europe/Stockholm"),
    publishedAt: timestamp({ withTimezone: true }),
    opensAt: timestamp({ withTimezone: true }),
    closesAt: timestamp({ withTimezone: true }),
    topicsInSequence: boolean().notNull().default(false),
    minutesPerTopic: integer(),
    referencePrefix: text(),
    referenceDigits: integer(),
    referenceMode: text().$type<"assigned" | "typed">().notNull().default("assigned"),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
    deletedAt: timestamp(),
  },
  (table) => [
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
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    name: text().notNull(),
    position: integer().notNull(),
    opensAt: timestamp({ withTimezone: true }),
    closesAt: timestamp({ withTimezone: true }),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
    deletedAt: timestamp(),
  },
  (table) => [
    index("topics_competition_id_idx").on(table.competitionId),
    check("topics_window_check", gt(table.closesAt, table.opensAt)),
  ],
);

export const classes = pgTable(
  "classes",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    name: text().notNull(),
    description: text().notNull().default(""),
    firstPosition: integer().notNull(),
    topicCount: integer().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
    deletedAt: timestamp(),
  },
  (table) => [
    index("classes_competition_id_idx").on(table.competitionId),
    check("classes_range_check", sql`${table.firstPosition} >= 1 and ${table.topicCount} >= 1`),
  ],
);

export const divisions = pgTable(
  "divisions",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    competitionId: uuid()
      .notNull()
      .references(() => competitions.id),
    name: text().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
    deletedAt: timestamp(),
  },
  (table) => [index("divisions_competition_id_idx").on(table.competitionId)],
);

export const participants = pgTable(
  "participants",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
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
    // Null while an organizer has added them in advance and they haven't registered yet.
    registeredAt: timestamp({ withTimezone: true }),
    // When they accepted the event's terms, which registering requires. Null on a row added in advance.
    termsAcceptedAt: timestamp({ withTimezone: true }),
    // Written by recordProgress, so the list can filter, count and sort by status in SQL (ADR-0012).
    submissionCount: integer().notNull().default(0),
    lastSubmittedAt: timestamp({ withTimezone: true }),
    finishesAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
    deletedAt: timestamp(),
  },
  (table) => [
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
    index("participants_user_id_idx").on(table.userId),
    index("participants_guest_token_hash_idx").on(table.guestTokenHash),
    index("participants_email_idx").on(table.email),
    index("participants_class_id_idx").on(table.classId),
    index("participants_division_id_idx").on(table.divisionId),
  ],
);

export const submissions = pgTable(
  "submissions",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    participantId: uuid()
      .notNull()
      .references(() => participants.id),
    topicId: uuid()
      .notNull()
      .references(() => topics.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (table) => [
    unique("submissions_participant_id_topic_id_unique").on(table.participantId, table.topicId),
    index("submissions_topic_id_idx").on(table.topicId),
  ],
);

export const judgingRounds = pgTable(
  "judging_rounds",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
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
    opensAt: timestamp({ withTimezone: true }),
    closesAt: timestamp({ withTimezone: true }),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
    deletedAt: timestamp(),
  },
  (table) => [
    index("judging_rounds_competition_id_idx").on(table.competitionId),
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
  },
  (table) => [
    primaryKey({ columns: [table.roundId, table.submissionId] }),
    index("judging_entries_submission_id_idx").on(table.submissionId),
  ],
);

export const judgingVoters = pgTable(
  "judging_voters",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    roundId: uuid()
      .notNull()
      .references(() => judgingRounds.id),
    participantId: uuid().references(() => participants.id),
    name: text().notNull(),
    email: text().notNull(),
    tokenHash: text().unique(),
    submittedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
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
    voterId: uuid()
      .notNull()
      .references(() => judgingVoters.id),
    submissionId: uuid()
      .notNull()
      .references(() => submissions.id),
    value: smallint().notNull(),
    favorite: boolean().notNull().default(false),
    note: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (table) => [
    primaryKey({ columns: [table.voterId, table.submissionId] }),
    index("judging_votes_submission_id_idx").on(table.submissionId),
    uniqueIndex("judging_votes_one_favorite")
      .on(table.voterId)
      .where(sql`${table.favorite}`),
  ],
);
