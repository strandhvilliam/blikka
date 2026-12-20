import * as CliError from "effect/cli/CliError";
import * as Schema from "effect/Schema";

export const CLI_VERSION = "0.1.0";
export const DEFAULT_API_URL = "https://api.blikka.se";
export const DEFAULT_CONCURRENCY = 12;
export const MIN_CONCURRENCY = 1;
export const MAX_CONCURRENCY = 32;

export const ExportScope = Schema.Literals(["all", "class", "topic", "round", "participant"]);

export type ExportScope = typeof ExportScope.Type;

export const ExportLayout = Schema.Literals(["by_participant", "by_topic"]);

export type ExportLayout = typeof ExportLayout.Type;

export const UserProfile = Schema.Struct({
  id: Schema.String,
  email: Schema.String,
  name: Schema.String,
});

export type UserProfile = typeof UserProfile.Type;

export const OrganizationItem = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  role: Schema.String,
});

export type OrganizationItem = typeof OrganizationItem.Type;

export const OrganizationList = Schema.Struct({
  items: Schema.Array(OrganizationItem),
});

export const CompetitionItem = Schema.Struct({
  id: Schema.String,
  organization_id: Schema.String,
  slug: Schema.String,
  name: Schema.String,
});

export type CompetitionItem = typeof CompetitionItem.Type;

export const CompetitionList = Schema.Struct({
  items: Schema.Array(CompetitionItem),
});

export const ExportSummary = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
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
  expires_at: Schema.String,
  revoked_at: Schema.NullOr(Schema.String),
  last_accessed_at: Schema.NullOr(Schema.String),
  created_at: Schema.String,
});

export type ExportSummary = typeof ExportSummary.Type;

export const ExportList = Schema.Struct({
  items: Schema.Array(ExportSummary),
});

export const ExportWithToken = Schema.Struct({
  export: ExportSummary,
  token: Schema.String,
});

export type ExportWithToken = typeof ExportWithToken.Type;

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
  created_at: Schema.String,
  expires_at: Schema.String,
});

export type ExportManifestInfo = typeof ExportManifestInfo.Type;

export const ExportManifestItem = Schema.Struct({
  path: Schema.String,
  byte_size: Schema.Int,
  content_type: Schema.String,
  url: Schema.String,
});

export type ExportManifestItem = typeof ExportManifestItem.Type;

export const ExportManifestPage = Schema.Struct({
  page: Schema.Int,
  page_count: Schema.Int,
  next_page: Schema.NullOr(Schema.Int),
  items: Schema.Array(ExportManifestItem),
});

export type ExportManifestPage = typeof ExportManifestPage.Type;

export const StoredCredential = Schema.Struct({
  token: Schema.String,
  email: Schema.String,
  name: Schema.String,
  saved_at: Schema.String,
});

export type StoredCredential = typeof StoredCredential.Type;

export const CredentialsFile = Schema.Struct({
  sessions: Schema.Record(Schema.String, StoredCredential),
});

export type CredentialsFile = typeof CredentialsFile.Type;

export const ApiErrorRecord = Schema.Record(Schema.String, Schema.Json);

export const decodeUserProfile = Schema.decodeUnknownOption(Schema.fromJsonString(UserProfile));
export const decodeOrganizationList = Schema.decodeUnknownOption(Schema.fromJsonString(OrganizationList));
export const decodeCompetitionList = Schema.decodeUnknownOption(Schema.fromJsonString(CompetitionList));
export const decodeExportList = Schema.decodeUnknownOption(Schema.fromJsonString(ExportList));
export const decodeExportWithToken = Schema.decodeUnknownOption(Schema.fromJsonString(ExportWithToken));
export const decodeManifestInfo = Schema.decodeUnknownOption(Schema.fromJsonString(ExportManifestInfo));
export const decodeManifestPage = Schema.decodeUnknownOption(Schema.fromJsonString(ExportManifestPage));
export const decodeCredentialsFile = Schema.decodeUnknownOption(Schema.fromJsonString(CredentialsFile));
export const encodeCredentialsFile = Schema.encodeSync(Schema.fromJsonString(CredentialsFile));
export const decodeApiErrorRecord = Schema.decodeUnknownOption(Schema.fromJsonString(ApiErrorRecord));

export class CliApiError extends Schema.TaggedError<CliApiError>()("CliApiError", {
  status: Schema.Int,
  reason: Schema.String,
  tag: Schema.optionalKey(Schema.String),
}) {
  override get message() {
    return this.reason;
  }

  override get [CliError.userMessage]() {
    return this.reason;
  }
}

export class NotLoggedInError extends Schema.TaggedError<NotLoggedInError>()("NotLoggedInError", {
  apiUrl: Schema.String,
}) {
  override get message() {
    return `Not logged in for ${this.apiUrl}. Run "blikka login --api ${this.apiUrl}" first.`;
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

export class CompetitionLookupError extends Schema.TaggedError<CompetitionLookupError>()("CompetitionLookupError", {
  query: Schema.String,
  reason: Schema.String,
}) {
  override get message() {
    return this.reason;
  }

  override get [CliError.userMessage]() {
    return this.reason;
  }
}

export class CredentialsStoreError extends Schema.TaggedError<CredentialsStoreError>()("CredentialsStoreError", {
  reason: Schema.String,
}) {
  override get message() {
    return this.reason;
  }

  override get [CliError.userMessage]() {
    return this.reason;
  }
}

export class ExportPullFailedError extends Schema.TaggedError<ExportPullFailedError>()("ExportPullFailedError", {
  failedCount: Schema.Int,
}) {
  override get message() {
    return `${this.failedCount} file(s) failed to download. Re-run the same command to retry only the missing files.`;
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

export const isCliApiError = Schema.is(CliApiError);
