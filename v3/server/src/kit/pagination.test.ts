import { expect, test } from "bun:test";
import * as Schema from "effect/Schema";
import { DEFAULT_PAGE_LIMIT, paginateSlice, pageWindow, paginationOf } from "./pagination.ts";
import { checkSchema } from "./property.ts";

const TotalCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(5_000));
const PageLimit = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(100));
const PageNumber = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(200));

test("paginationOf satisfies ceiling bounds for all non-negative counts and positive limits", () =>
  checkSchema(Schema.Struct({ totalCount: TotalCount, limit: PageLimit }), ({ totalCount, limit }) => {
    const pagination = paginationOf(totalCount, limit);

    if (pagination.total_count !== totalCount) {
      return false;
    }

    if (totalCount === 0) {
      return pagination.max_page === 0;
    }

    return (pagination.max_page - 1) * limit < totalCount && totalCount <= pagination.max_page * limit;
  }));

test("pageWindow defaults to page 1 and DEFAULT_PAGE_LIMIT and computes exact zero-based offsets", () =>
  checkSchema(
    Schema.Struct({
      page: Schema.optionalKey(PageNumber),
      limit: Schema.optionalKey(PageLimit),
    }),
    (params) => {
      const window = pageWindow(params);
      const expectedPage = params.page ?? 1;
      const expectedLimit = params.limit ?? DEFAULT_PAGE_LIMIT;

      return (
        window.page === expectedPage &&
        window.limit === expectedLimit &&
        window.offset === (expectedPage - 1) * expectedLimit &&
        window.offset >= 0
      );
    },
  ));

test("paginateSlice partitions every row across pages 1..max_page without loss or duplication", () =>
  checkSchema(
    Schema.Struct({
      rows: Schema.Array(Schema.Int).check(Schema.isMaxLength(120)),
      limit: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(25)),
    }),
    ({ rows, limit }) => {
      const first = paginateSlice(rows, { page: 1, limit });

      if (first.pagination.total_count !== rows.length) {
        return false;
      }

      const collected: Array<number> = [];

      for (let page = 1; page <= first.pagination.max_page; page++) {
        const slice = paginateSlice(rows, { page, limit });

        if (slice.items.length > limit || slice.items.length === 0) {
          return false;
        }

        collected.push(...slice.items);
      }

      const pastEnd = paginateSlice(rows, { page: first.pagination.max_page + 1, limit });

      if (pastEnd.items.length !== 0) {
        return false;
      }

      if (collected.length !== rows.length) {
        return false;
      }

      return collected.every((value, index) => value === rows[index]);
    },
  ));

test("paginateSlice on empty input returns zero pages and empty items", () => {
  expect(paginateSlice([])).toEqual({
    items: [],
    pagination: { total_count: 0, max_page: 0 },
  });
});
