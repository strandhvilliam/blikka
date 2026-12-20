import { boolean, index, integer, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { idColumn, timestamps, timestamptz } from "../columns.ts";

const pgTable = snakeCase.table;

export const user = pgTable("user", {
  id: idColumn(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  platformRole: text().notNull().default("user"),
  // When they agreed to Blikka's terms and privacy policy by signing up; null for accounts made before this.
  termsAcceptedAt: timestamptz(),
  // Version of Blikka's platform terms accepted at sign-up; null for accounts made before version tracking.
  termsVersion: text(),
  ...timestamps(),
});

export const session = pgTable(
  "session",
  {
    id: idColumn(),
    expiresAt: timestamptz().notNull(),
    token: text().notNull().unique(),
    ...timestamps(),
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
    id: idColumn(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamptz(),
    refreshTokenExpiresAt: timestamptz(),
    scope: text(),
    password: text(),
    ...timestamps(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: idColumn(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamptz().notNull(),
    ...timestamps(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const otpSends = pgTable("otp_sends", {
  email: text().primaryKey(),
  count: integer().notNull(),
  windowStart: timestamptz().notNull(),
});
