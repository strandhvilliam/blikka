import * as Schema from "effect/Schema";
import { Timestamps, UUID } from "../kit/schemas.ts";

export const EXPORT_TTL_SECONDS = 7 * 86_400;
export const EXPORT_URL_TTL_SECONDS = 900;
export const EXPORT_PAGE_SIZE = 200;
export const EXPORT_MAX_PAGE_SIZE = 500;

export const ExportScope = Schema.Literals(["all", "class", "topic", "round", "participant"]);

export type ExportScope = typeof ExportScope.Type;

export const ExportLayout = Schema.Literals(["by_participant", "by_topic"]);

export type ExportLayout = typeof ExportLayout.Type;

export const ExportSummary = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  created_by: Schema.NullOr(Schema.String),
  scope: ExportScope,
  scope_id: Schema.NullOr(Schema.String),
  layout: ExportLayout,
  anonymize: Schema.Boolean,
  include_contact_sheets: Schema.Boolean,
  include_metadata_csv: Schema.Boolean,
  total_files: Schema.Int,
  total_bytes: Schema.Int,
  page_count: Schema.Int,
  page_size: Schema.Int,
  expires_at: Schema.Date,
  revoked_at: Schema.NullOr(Schema.Date),
  last_accessed_at: Schema.NullOr(Schema.Date),
  ...Timestamps,
}).annotate({ identifier: "ExportSummary" });

export type ExportSummary = typeof ExportSummary.Type;

export const ExportWithToken = Schema.Struct({
  export: ExportSummary,
  token: Schema.String,
}).annotate({ identifier: "ExportWithToken" });

export type ExportWithToken = typeof ExportWithToken.Type;

export const ExportList = Schema.Struct({
  items: Schema.Array(ExportSummary),
}).annotate({ identifier: "ExportList" });

export type ExportList = typeof ExportList.Type;

export const ExportCreatePayload = Schema.Struct({
  scope: Schema.optionalKey(ExportScope),
  scope_id: Schema.optionalKey(Schema.NullOr(UUID)),
  layout: Schema.optionalKey(ExportLayout),
  anonymize: Schema.optionalKey(Schema.Boolean),
  include_contact_sheets: Schema.optionalKey(Schema.Boolean),
  include_metadata_csv: Schema.optionalKey(Schema.Boolean),
  page_size: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: EXPORT_MAX_PAGE_SIZE }))),
}).annotate({ identifier: "ExportCreatePayload" });

export type ExportCreatePayload = typeof ExportCreatePayload.Type;

export const ExportManifestInfo = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  competition_name: Schema.String,
  competition_slug: Schema.String,
  scope: ExportScope,
  scope_id: Schema.NullOr(Schema.String),
  layout: ExportLayout,
  anonymize: Schema.Boolean,
  include_contact_sheets: Schema.Boolean,
  include_metadata_csv: Schema.Boolean,
  total_files: Schema.Int,
  total_bytes: Schema.Int,
  page_count: Schema.Int,
  page_size: Schema.Int,
  created_at: Schema.Date,
  expires_at: Schema.Date,
}).annotate({ identifier: "ExportManifestInfo" });

export type ExportManifestInfo = typeof ExportManifestInfo.Type;

export const ExportManifestItem = Schema.Struct({
  path: Schema.String,
  byte_size: Schema.Int,
  content_type: Schema.String,
  url: Schema.String,
}).annotate({ identifier: "ExportManifestItem" });

export type ExportManifestItem = typeof ExportManifestItem.Type;

export const ExportManifestPage = Schema.Struct({
  page: Schema.Int,
  page_count: Schema.Int,
  next_page: Schema.NullOr(Schema.Int),
  items: Schema.Array(ExportManifestItem),
}).annotate({ identifier: "ExportManifestPage" });

export type ExportManifestPage = typeof ExportManifestPage.Type;

export const StoredExportPageItem = Schema.Struct({
  object_key: Schema.String,
  path: Schema.String,
  byte_size: Schema.Int,
  content_type: Schema.String,
});

export type StoredExportPageItem = typeof StoredExportPageItem.Type;

export const StoredExportPage = Schema.Struct({
  items: Schema.Array(StoredExportPageItem),
});

export type StoredExportPage = typeof StoredExportPage.Type;

export const ExportPageParam = Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0));

export class ExportNotFound extends Schema.TaggedError<ExportNotFound>()(
  "ExportNotFound",
  {},
  { httpApiStatus: 404 },
) {}

export class ExportEmpty extends Schema.TaggedError<ExportEmpty>()("ExportEmpty", {}, { httpApiStatus: 409 }) {}

export class ExportInvalidScope extends Schema.TaggedError<ExportInvalidScope>()(
  "ExportInvalidScope",
  {},
  { httpApiStatus: 400 },
) {}

export class ExportTokenInvalid extends Schema.TaggedError<ExportTokenInvalid>()(
  "ExportTokenInvalid",
  {},
  { httpApiStatus: 401 },
) {}

export class ExportExpired extends Schema.TaggedError<ExportExpired>()("ExportExpired", {}, { httpApiStatus: 410 }) {}

export class ExportPageNotFound extends Schema.TaggedError<ExportPageNotFound>()(
  "ExportPageNotFound",
  {},
  { httpApiStatus: 404 },
) {}

export class ExportCorrupted extends Schema.TaggedError<ExportCorrupted>()(
  "ExportCorrupted",
  {},
  { httpApiStatus: 500 },
) {}
