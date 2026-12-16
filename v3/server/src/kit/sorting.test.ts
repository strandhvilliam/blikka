import { test } from "bun:test";
import * as Schema from "effect/Schema";
import { checkSchema } from "./property.ts";
import { defineSorting } from "./sorting.ts";

const sorting = defineSorting(["reference", "name", "topics", "last_submitted_at"] as const);

test("defineSorting.parse round-trips every schema-valid sort value", () =>
  checkSchema(sorting.schema, (value) => {
    const parsed = sorting.parse(value);
    const reconstructed = parsed.descending ? `-${parsed.key}` : parsed.key;

    return reconstructed === value;
  }));

test("defineSorting.schema accepts only declared keys and their descending forms", () =>
  checkSchema(Schema.String, (raw) => {
    const allowed = new Set([
      "reference",
      "-reference",
      "name",
      "-name",
      "topics",
      "-topics",
      "last_submitted_at",
      "-last_submitted_at",
    ]);

    return Schema.is(sorting.schema)(raw) === allowed.has(raw);
  }));
