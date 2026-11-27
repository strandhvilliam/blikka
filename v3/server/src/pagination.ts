import * as Schema from "effect/Schema";

export const PageQuery = {
  page: Schema.optionalKey(Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1))),
  limit: Schema.optionalKey(
    Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(100)),
  ),
};

export const Pagination = Schema.Struct({
  total_count: Schema.Int,
  max_page: Schema.Int,
});
