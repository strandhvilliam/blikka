import * as Schema from "effect/Schema";
import { ShortName, Timestamps, UUID } from "../kit/schemas.ts";

export const MAX_SPONSOR_LOGO_BYTES = 5 * 1024 * 1024;
export const SPONSOR_LOGO_UPLOAD_TTL_SECONDS = 900;

export const SponsorLogoVariant = Schema.Literals(["light", "dark"]);

export type SponsorLogoVariant = typeof SponsorLogoVariant.Type;

export const SponsorLogoContentType = Schema.Literals(["image/svg+xml", "image/png", "image/webp", "image/jpeg"]);

export type SponsorLogoContentType = typeof SponsorLogoContentType.Type;

export const SponsorName = ShortName;

export const SponsorLabel = Schema.Trim.check(Schema.isMaxLength(60));

export const SponsorWebsiteUrl = Schema.Trim.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(500),
  Schema.makeFilter((value: string) => {
    try {
      const parsed = new URL(value);

      return parsed.protocol === "http:" || parsed.protocol === "https:" ? true : "must be an http or https URL";
    } catch {
      return "must be a valid URL";
    }
  }),
);

export const Sponsor = Schema.Struct({
  id: Schema.String,
  organization_id: Schema.String,
  name: Schema.String,
  website_url: Schema.NullOr(Schema.String),
  logo_url: Schema.NullOr(Schema.String),
  logo_content_type: Schema.NullOr(SponsorLogoContentType),
  dark_logo_url: Schema.NullOr(Schema.String),
  dark_logo_content_type: Schema.NullOr(SponsorLogoContentType),
  ...Timestamps,
}).annotate({ identifier: "Sponsor" });

export type Sponsor = typeof Sponsor.Type;

export const SponsorCreate = Schema.Struct({
  organization_id: UUID,
  name: SponsorName,
  website_url: Schema.optionalKey(Schema.NullOr(SponsorWebsiteUrl)),
}).annotate({ identifier: "SponsorCreate" });

export type SponsorCreate = typeof SponsorCreate.Type;

export const SponsorUpdate = Schema.Struct({
  name: Schema.optionalKey(SponsorName),
  website_url: Schema.optionalKey(Schema.NullOr(SponsorWebsiteUrl)),
}).annotate({ identifier: "SponsorUpdate" });

export type SponsorUpdate = typeof SponsorUpdate.Type;

export const PrepareSponsorLogoPayload = Schema.Struct({
  variant: SponsorLogoVariant,
  content_type: SponsorLogoContentType,
}).annotate({ identifier: "PrepareSponsorLogoPayload" });

export type PrepareSponsorLogoPayload = typeof PrepareSponsorLogoPayload.Type;

export const PrepareSponsorLogoResponse = Schema.Struct({
  asset_id: Schema.String,
  upload_url: Schema.String,
  content_type: SponsorLogoContentType,
  expires_in: Schema.Int,
}).annotate({ identifier: "PrepareSponsorLogoResponse" });

export type PrepareSponsorLogoResponse = typeof PrepareSponsorLogoResponse.Type;

export const CommitSponsorLogoPayload = Schema.Struct({
  variant: SponsorLogoVariant,
  asset_id: UUID,
}).annotate({ identifier: "CommitSponsorLogoPayload" });

export type CommitSponsorLogoPayload = typeof CommitSponsorLogoPayload.Type;

export const CompetitionSponsor = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  sponsor_id: Schema.String,
  position: Schema.Int,
  label: Schema.String,
  featured: Schema.Boolean,
  show_on_welcome: Schema.Boolean,
  show_on_finished: Schema.Boolean,
  show_on_portal: Schema.Boolean,
  show_on_contact_sheet: Schema.Boolean,
  sponsor: Sponsor,
  ...Timestamps,
}).annotate({ identifier: "CompetitionSponsor" });

export type CompetitionSponsor = typeof CompetitionSponsor.Type;

export const CompetitionSponsorAttach = Schema.Struct({
  competition_id: UUID,
  sponsor_id: UUID,
  label: Schema.optionalKey(SponsorLabel),
  featured: Schema.optionalKey(Schema.Boolean),
  show_on_welcome: Schema.optionalKey(Schema.Boolean),
  show_on_finished: Schema.optionalKey(Schema.Boolean),
  show_on_portal: Schema.optionalKey(Schema.Boolean),
  show_on_contact_sheet: Schema.optionalKey(Schema.Boolean),
}).annotate({ identifier: "CompetitionSponsorAttach" });

export type CompetitionSponsorAttach = typeof CompetitionSponsorAttach.Type;

export const CompetitionSponsorUpdate = Schema.Struct({
  position: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
  label: Schema.optionalKey(SponsorLabel),
  featured: Schema.optionalKey(Schema.Boolean),
  show_on_welcome: Schema.optionalKey(Schema.Boolean),
  show_on_finished: Schema.optionalKey(Schema.Boolean),
  show_on_portal: Schema.optionalKey(Schema.Boolean),
  show_on_contact_sheet: Schema.optionalKey(Schema.Boolean),
}).annotate({ identifier: "CompetitionSponsorUpdate" });

export type CompetitionSponsorUpdate = typeof CompetitionSponsorUpdate.Type;

export class SponsorNotFound extends Schema.TaggedError<SponsorNotFound>()(
  "SponsorNotFound",
  {},
  { httpApiStatus: 404 },
) {}

export class CompetitionSponsorNotFound extends Schema.TaggedError<CompetitionSponsorNotFound>()(
  "CompetitionSponsorNotFound",
  {},
  { httpApiStatus: 404 },
) {}

export class SponsorAlreadyAttached extends Schema.TaggedError<SponsorAlreadyAttached>()(
  "SponsorAlreadyAttached",
  {},
  { httpApiStatus: 409 },
) {}

export class SponsorLogoMissing extends Schema.TaggedError<SponsorLogoMissing>()(
  "SponsorLogoMissing",
  {},
  { httpApiStatus: 400 },
) {}

export class SponsorLogoTooLarge extends Schema.TaggedError<SponsorLogoTooLarge>()(
  "SponsorLogoTooLarge",
  {},
  { httpApiStatus: 413 },
) {}

export class SponsorLogoUnsupported extends Schema.TaggedError<SponsorLogoUnsupported>()(
  "SponsorLogoUnsupported",
  {},
  { httpApiStatus: 400 },
) {}
