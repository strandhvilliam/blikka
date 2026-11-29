import { expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { rolledBack } from "../db/testDb.ts";
import { splitName } from "./name.ts";

const names = ["Ada Lovelace", "Anna Maria Berg", "Anna  Maria Berg", "Cher", "  Grace Hopper  "];

test("a name splits at its last space, and without one it is all first name", () => {
  expect(names.map(splitName)).toEqual([
    { firstName: "Ada", lastName: "Lovelace" },
    { firstName: "Anna Maria", lastName: "Berg" },
    { firstName: "Anna  Maria", lastName: "Berg" },
    { firstName: "Cher", lastName: "" },
    { firstName: "Grace", lastName: "Hopper" },
  ]);
});

test("the migration backfills existing names the same way", () =>
  rolledBack(async (tx) => {
    const migration = await Bun.file(
      new URL("../../drizzle/0024_participant_first_last_name.sql", import.meta.url),
    ).text();

    const backfill = migration.split("--> statement-breakpoint").find((statement) => statement.includes("UPDATE"))!;

    // A temporary table shadows participants for this transaction, so the migration's own UPDATE runs on these names.
    await tx.execute(sql`create temp table participants (name text, first_name text, last_name text) on commit drop`);

    for (const name of names) {
      await tx.execute(sql`insert into participants (name) values (${name.trim()})`);
    }

    await tx.execute(sql.raw(backfill));

    const { rows } = await tx.execute<{ name: string; first_name: string; last_name: string }>(
      sql`select name, first_name, last_name from participants`,
    );

    expect(rows.map((row) => ({ firstName: row.first_name, lastName: row.last_name }))).toEqual(
      rows.map((row) => splitName(row.name)),
    );
  }));
