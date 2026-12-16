import * as Schema from "effect/Schema";
import { UUID } from "../kit/schemas.ts";

export const MAX_PHOTO_BYTES = 100 * 1024 * 1024;
export const MAX_BATCH_SIZE = 50;
export const UPLOAD_URL_TTL_SECONDS = 3_600;

export const AllowedContentType = Schema.Literals([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export type AllowedContentType = typeof AllowedContentType.Type;

export const PhotoExif = Schema.Struct({
  camera: Schema.NullOr(Schema.String),
  make: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
  lens: Schema.NullOr(Schema.String),
  focal_length: Schema.NullOr(Schema.Number),
  focal_length_35mm: Schema.NullOr(Schema.Int),
  aperture: Schema.NullOr(Schema.Number),
  shutter_speed: Schema.NullOr(Schema.String),
  iso: Schema.NullOr(Schema.Int),
  exposure_bias: Schema.NullOr(Schema.Number),
  flash: Schema.NullOr(Schema.String),
  white_balance: Schema.NullOr(Schema.String),
  taken_at: Schema.NullOr(Schema.String),
  raw_taken_at: Schema.NullOr(Schema.String),
  software: Schema.NullOr(Schema.String),
  width: Schema.NullOr(Schema.Int),
  height: Schema.NullOr(Schema.Int),
  orientation: Schema.NullOr(Schema.Int),
}).annotate({ identifier: "PhotoExif" });

export type PhotoExif = typeof PhotoExif.Type;

export const UploadedPhoto = Schema.Struct({
  id: Schema.String,
  content_type: Schema.String,
  byte_size: Schema.Int,
  exif: Schema.NullOr(PhotoExif),
  created_at: Schema.Date,
}).annotate({ identifier: "UploadedPhoto" });

export type UploadedPhoto = typeof UploadedPhoto.Type;

export const PrepareUploadItem = Schema.Struct({
  topic_id: UUID,
  content_type: AllowedContentType,
  byte_size: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_PHOTO_BYTES })),
});

export type PrepareUploadItem = typeof PrepareUploadItem.Type;

export const PrepareUploadsPayload = Schema.Struct({
  participant_id: UUID,
  items: Schema.Array(PrepareUploadItem).check(Schema.isMinLength(1), Schema.isMaxLength(MAX_BATCH_SIZE)),
});

export type PrepareUploadsPayload = typeof PrepareUploadsPayload.Type;

export const PreparedUpload = Schema.Struct({
  topic_id: Schema.String,
  photo_id: Schema.String,
  upload_url: Schema.String,
  content_type: AllowedContentType,
  expires_in: Schema.Int,
}).annotate({ identifier: "PreparedUpload" });

export type PreparedUpload = typeof PreparedUpload.Type;

export const PrepareUploadsResponse = Schema.Struct({
  items: Schema.Array(PreparedUpload),
}).annotate({ identifier: "PrepareUploadsResponse" });

export type PrepareUploadsResponse = typeof PrepareUploadsResponse.Type;

export const CommitUploadItem = Schema.Struct({
  topic_id: UUID,
  photo_id: UUID,
});

export type CommitUploadItem = typeof CommitUploadItem.Type;

export const CommitUploadsPayload = Schema.Struct({
  participant_id: UUID,
  items: Schema.Array(CommitUploadItem).check(Schema.isMinLength(1), Schema.isMaxLength(MAX_BATCH_SIZE)),
});

export type CommitUploadsPayload = typeof CommitUploadsPayload.Type;

export const RejectionReason = Schema.Literals([
  "topic_not_found",
  "topic_not_open",
  "missing_file",
  "too_large",
  "unsupported_format",
]);

export type RejectionReason = typeof RejectionReason.Type;

export const CommittedUpload = Schema.Struct({
  submission_id: Schema.String,
  topic_id: Schema.String,
  photo: UploadedPhoto,
  created_at: Schema.Date,
  updated_at: Schema.Date,
}).annotate({ identifier: "CommittedUpload" });

export type CommittedUpload = typeof CommittedUpload.Type;

export const RejectedUpload = Schema.Struct({
  topic_id: Schema.String,
  photo_id: Schema.String,
  reason: RejectionReason,
}).annotate({ identifier: "RejectedUpload" });

export type RejectedUpload = typeof RejectedUpload.Type;

export const CommitUploadsResponse = Schema.Struct({
  committed: Schema.Array(CommittedUpload),
  rejected: Schema.Array(RejectedUpload),
}).annotate({ identifier: "CommitUploadsResponse" });

export type CommitUploadsResponse = typeof CommitUploadsResponse.Type;

export class DuplicateTopics extends Schema.TaggedError<DuplicateTopics>()(
  "DuplicateTopics",
  {},
  { httpApiStatus: 400 },
) {}
