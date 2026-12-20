import { index, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { idColumn, softDeletable } from "../columns.ts";
import { organizations } from "./organizations.ts";

const pgTable = snakeCase.table;

export const sponsors = pgTable(
  "sponsors",
  {
    id: idColumn(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id),
    name: text().notNull(),
    websiteUrl: text(),
    logoKey: text(),
    logoContentType: text(),
    logoEtag: text(),
    darkLogoKey: text(),
    darkLogoContentType: text(),
    darkLogoEtag: text(),
    ...softDeletable(),
  },
  (table) => [index("sponsors_organization_id_idx").on(table.organizationId)],
);
