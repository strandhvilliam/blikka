import { ComputedContactSheetLayout, ContactSheetConfig, ContactSheetPreset } from "@blikka/photos/contactSheet";
import * as Schema from "effect/Schema";
import { Timestamps, UUID } from "../kit/schemas.ts";

export { ComputedContactSheetLayout, ContactSheetConfig, ContactSheetPreset };

export const CONTACT_SHEET_DOWNLOAD_TTL_SECONDS = 900;
export const CONTACT_SHEET_RENDER_URL_TTL_SECONDS = 900;

export const ContactSheetPaperSize = ContactSheetPreset;

export type ContactSheetPaperSize = ContactSheetPreset;

export const ContactSheetStatus = Schema.Literals(["pending", "rendering", "ready", "failed"]);

export type ContactSheetStatus = typeof ContactSheetStatus.Type;

export const ContactSheet = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  participant_id: Schema.String,
  paper_size: ContactSheetPaperSize,
  config_hash: Schema.NullOr(Schema.String),
  status: ContactSheetStatus,
  batch_id: Schema.NullOr(Schema.String),
  byte_size: Schema.NullOr(Schema.Int),
  photo_count: Schema.Int,
  page_count: Schema.NullOr(Schema.Int),
  error: Schema.NullOr(Schema.String),
  generated_at: Schema.NullOr(Schema.Date),
  ...Timestamps,
}).annotate({ identifier: "ContactSheet" });

export type ContactSheet = typeof ContactSheet.Type;

export const ContactSheetList = Schema.Struct({
  items: Schema.Array(ContactSheet),
}).annotate({ identifier: "ContactSheetList" });

export type ContactSheetList = typeof ContactSheetList.Type;

export const ContactSheetSponsor = Schema.Struct({
  id: Schema.String,
  sponsor_id: Schema.String,
  name: Schema.String,
  logo_url: Schema.NullOr(Schema.String),
  dark_logo_url: Schema.NullOr(Schema.String),
}).annotate({ identifier: "ContactSheetSponsor" });

export type ContactSheetSponsor = typeof ContactSheetSponsor.Type;

export const CompetitionContactSheetsSummary = Schema.Struct({
  competition_id: Schema.String,
  config: ContactSheetConfig,
  config_hash: Schema.String,
  sponsors: Schema.Array(ContactSheetSponsor),
  total_eligible: Schema.Int,
  pending: Schema.Int,
  rendering: Schema.Int,
  ready: Schema.Int,
  stale: Schema.Int,
  failed: Schema.Int,
  items: Schema.Array(ContactSheet),
}).annotate({ identifier: "CompetitionContactSheetsSummary" });

export type CompetitionContactSheetsSummary = typeof CompetitionContactSheetsSummary.Type;

export const GenerateCompetitionContactSheetsPayload = Schema.Struct({
  only_failed: Schema.optionalKey(Schema.Boolean),
  only_stale: Schema.optionalKey(Schema.Boolean),
}).annotate({ identifier: "GenerateCompetitionContactSheetsPayload" });

export type GenerateCompetitionContactSheetsPayload = typeof GenerateCompetitionContactSheetsPayload.Type;

export const GenerateCompetitionContactSheetsResponse = Schema.Struct({
  batch_id: Schema.String,
  config_hash: Schema.String,
  queued: Schema.Int,
}).annotate({ identifier: "GenerateCompetitionContactSheetsResponse" });

export type GenerateCompetitionContactSheetsResponse = typeof GenerateCompetitionContactSheetsResponse.Type;

export const ContactSheetDownload = Schema.Struct({
  url: Schema.String,
  filename: Schema.String,
  byte_size: Schema.Int,
  page_count: Schema.Int,
  expires_in: Schema.Int,
}).annotate({ identifier: "ContactSheetDownload" });

export type ContactSheetDownload = typeof ContactSheetDownload.Type;

export const ContactSheetPreviewFrame = Schema.Struct({
  position: Schema.Int,
  topic_id: Schema.String,
  topic_name: Schema.String,
  photo_url: Schema.NullOr(Schema.String),
}).annotate({ identifier: "ContactSheetPreviewFrame" });

export type ContactSheetPreviewFrame = typeof ContactSheetPreviewFrame.Type;

export const ParticipantContactSheetPreview = Schema.Struct({
  participant_id: Schema.String,
  reference: Schema.String,
  frames: Schema.Array(ContactSheetPreviewFrame),
}).annotate({ identifier: "ParticipantContactSheetPreview" });

export type ParticipantContactSheetPreview = typeof ParticipantContactSheetPreview.Type;

export const ContactSheetJob = Schema.Struct({
  contact_sheet_id: UUID,
  competition_id: UUID,
  participant_id: UUID,
  batch_id: Schema.NullOr(UUID),
}).annotate({ identifier: "ContactSheetJob" });

export type ContactSheetJob = typeof ContactSheetJob.Type;

export const RenderPalette = Schema.Struct({
  fill: Schema.String,
  mat: Schema.String,
  matBorder: Schema.String,
  caption: Schema.String,
  mutedCaption: Schema.String,
  reference: Schema.String,
});

export type RenderPalette = typeof RenderPalette.Type;

export const RenderFrameInput = Schema.Struct({
  position: Schema.Int,
  topicName: Schema.String,
  photoUrl: Schema.NullOr(Schema.String),
});

export type RenderFrameInput = typeof RenderFrameInput.Type;

export const RenderSponsorInput = Schema.Struct({
  name: Schema.String,
  logoUrl: Schema.String,
  contentType: Schema.String,
  needsLightPlate: Schema.Boolean,
});

export type RenderSponsorInput = typeof RenderSponsorInput.Type;

export const RenderContactSheetRequest = Schema.Struct({
  config: ContactSheetConfig,
  palette: RenderPalette,
  reference: Schema.String,
  layout: ComputedContactSheetLayout,
  frames: Schema.Array(RenderFrameInput),
  sponsors: Schema.Array(RenderSponsorInput),
  output: Schema.Struct({
    pdfUploadUrl: Schema.String,
  }),
});

export type RenderContactSheetRequest = typeof RenderContactSheetRequest.Type;

export const RenderContactSheetResponse = Schema.Struct({
  ok: Schema.Literal(true),
  byteSize: Schema.Int,
  pageCount: Schema.Int,
  renderedFrames: Schema.Int,
});

export type RenderContactSheetResponse = typeof RenderContactSheetResponse.Type;

export class ContactSheetNotFound extends Schema.TaggedError<ContactSheetNotFound>()(
  "ContactSheetNotFound",
  {},
  { httpApiStatus: 404 },
) {}

export class ContactSheetNotReady extends Schema.TaggedError<ContactSheetNotReady>()(
  "ContactSheetNotReady",
  {},
  { httpApiStatus: 409 },
) {}

export class ParticipantHasNoPhotos extends Schema.TaggedError<ParticipantHasNoPhotos>()(
  "ParticipantHasNoPhotos",
  {},
  { httpApiStatus: 409 },
) {}
