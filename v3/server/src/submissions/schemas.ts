import * as Schema from "effect/Schema";
import { PageQuery, UUID } from "../kit/schemas.ts";
import { UploadedPhoto } from "../uploads/schemas.ts";

export const Submission = Schema.Struct({
  id: Schema.String,
  participant_id: Schema.String,
  topic_id: Schema.String,
  photo: Schema.optionalKey(Schema.NullOr(UploadedPhoto)),
  created_at: Schema.Date,
  updated_at: Schema.Date,
}).annotate({ identifier: "Submission" });

export type Submission = typeof Submission.Type;

export const SubmissionListQuery = Schema.Struct({
  competition_id: Schema.optionalKey(UUID),
  participant_id: Schema.optionalKey(UUID),
  topic_id: Schema.optionalKey(UUID),
  ...PageQuery,
});

export type SubmissionListQuery = typeof SubmissionListQuery.Type;

export class SubmissionNotFound extends Schema.TaggedError<SubmissionNotFound>()(
  "SubmissionNotFound",
  {},
  { httpApiStatus: 404 },
) {}
