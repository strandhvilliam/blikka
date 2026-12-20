import { isNull, sql } from "drizzle-orm";
import { type AnyPgColumn, check, index, integer, snakeCase, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAtColumn, deletedAtColumn, idColumn, softDeletable, timestamptz } from "../columns.ts";
import { user } from "./auth.ts";

const pgTable = snakeCase.table;

export const organizations = pgTable(
  "organizations",
  {
    id: idColumn(),
    slug: text().notNull(),
    name: text().notNull(),
    avatarKey: text(),
    avatarContentType: text(),
    avatarEtag: text(),
    // Currently active organizer terms version shown to new participants; null when no custom terms are active.
    activeTermsVersionId: uuid().references((): AnyPgColumn => organizationTermsVersions.id, { onDelete: "set null" }),
    ...softDeletable(),
  },
  (table) => [uniqueIndex("organizations_slug_unique").on(table.slug).where(isNull(table.deletedAt))],
);

export const organizationTermsVersions = pgTable(
  "organization_terms_versions",
  {
    id: idColumn(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id),
    version: integer().notNull(),
    contentEn: text().notNull().default(""),
    contentSv: text().notNull().default(""),
    contentHash: text().notNull(),
    createdBy: uuid().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAtColumn(),
  },
  (table) => [
    uniqueIndex("organization_terms_versions_org_version_unique").on(table.organizationId, table.version),
    index("organization_terms_versions_org_id_idx").on(table.organizationId),
    check("organization_terms_versions_version_check", sql`${table.version} >= 1`),
    check(
      "organization_terms_versions_non_empty_check",
      sql`length(trim(${table.contentEn})) > 0 or length(trim(${table.contentSv})) > 0`,
    ),
  ],
);

export const organizationMembers = pgTable(
  "organization_members",
  {
    id: idColumn(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id),
    userId: uuid()
      .notNull()
      .references(() => user.id),
    role: text().$type<"owner" | "admin">().notNull().default("admin"),
    createdAt: createdAtColumn(),
    deletedAt: deletedAtColumn(),
  },
  (table) => [
    uniqueIndex("organization_members_org_user_live_unique")
      .on(table.organizationId, table.userId)
      .where(isNull(table.deletedAt)),
    index("organization_members_user_id_idx").on(table.userId),
    uniqueIndex("organization_members_one_owner")
      .on(table.organizationId)
      .where(sql`${table.role} = 'owner' and ${table.deletedAt} is null`),
  ],
);

export const organizationInvitations = pgTable(
  "organization_invitations",
  {
    id: idColumn(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id),
    email: text().notNull(),
    invitedBy: uuid()
      .notNull()
      .references(() => user.id),
    expiresAt: timestamptz().notNull(),
    acceptedAt: timestamptz(),
    revokedAt: timestamptz(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    uniqueIndex("organization_invitations_open_unique")
      .on(table.organizationId, table.email)
      .where(sql`${table.acceptedAt} is null and ${table.revokedAt} is null`),
    index("organization_invitations_email_idx").on(table.email),
    index("organization_invitations_invited_by_idx").on(table.invitedBy),
  ],
);
