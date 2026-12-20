import * as Schema from "effect/Schema";

export const UUID = Schema.String.check(Schema.isUUID());

export const ShortName = Schema.Trim.check(Schema.isNonEmpty(), Schema.isMaxLength(100));

export const LongText = Schema.Trim.check(Schema.isMaxLength(2000));

export const slugify = (name: string, fallback: string): string =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "") || fallback;

const EMAIL_PATTERN =
  /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.(?:[a-zA-Z]{2,}|xn--[a-zA-Z0-9-]{2,})$/;

export const Email = Schema.Trim.check(Schema.isPattern(EMAIL_PATTERN), Schema.isMaxLength(254));

export const Reference = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(999_999_999));

export const ReferenceFromString = Schema.FiniteFromString.check(
  Schema.isInt(),
  Schema.isGreaterThanOrEqualTo(1),
  Schema.isLessThanOrEqualTo(999_999_999),
);

export const Timestamps = {
  created_at: Schema.Date,
  updated_at: Schema.Date,
};

export const PageQuery = {
  page: Schema.optionalKey(Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1))),
  limit: Schema.optionalKey(
    Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(100)),
  ),
};

export type PageParams = {
  readonly page?: number;
  readonly limit?: number;
};

export const Pagination = Schema.Struct({
  total_count: Schema.Int,
  max_page: Schema.Int,
}).annotate({ identifier: "Pagination" });

export type Pagination = typeof Pagination.Type;

export type Paginated<T> = {
  readonly items: ReadonlyArray<T>;
  readonly pagination: Pagination;
};

export const ListResource = <S extends Schema.Top>(item: S, identifier?: string) => {
  const schema = Schema.Struct({
    items: Schema.Array(item),
    pagination: Pagination,
  });

  return identifier ? schema.annotate({ identifier }) : schema;
};
