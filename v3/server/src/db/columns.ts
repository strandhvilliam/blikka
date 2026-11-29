import { sql } from "drizzle-orm";
import { timestamp, uuid } from "drizzle-orm/pg-core";

export const idColumn = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);

export const timestamptz = () => timestamp({ withTimezone: true });

export const createdAtColumn = () => timestamptz().notNull().defaultNow();

export const updatedAtColumn = () =>
  timestamptz()
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`);

export const deletedAtColumn = () => timestamptz();

export const timestamps = () => ({
  createdAt: createdAtColumn(),
  updatedAt: updatedAtColumn(),
});

export const softDeletable = () => ({
  ...timestamps(),
  deletedAt: deletedAtColumn(),
});
