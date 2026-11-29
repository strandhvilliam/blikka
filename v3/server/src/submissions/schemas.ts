import * as Schema from "effect/Schema";
import { UUID } from "../kit/schemas.ts";

export const Submission = Schema.Struct({
  id: Schema.String,
  participant_id: Schema.String,
  topic_id: Schema.String,
  created_at: Schema.Date,
  updated_at: Schema.Date,
});

export type Submission = typeof Submission.Type;

export const SubmissionListQuery = Schema.Struct({
  competition_id: Schema.optionalKey(UUID),
  participant_id: Schema.optionalKey(UUID),
  topic_id: Schema.optionalKey(UUID),
});

export type SubmissionListQuery = typeof SubmissionListQuery.Type;

export class SubmissionNotFound extends Schema.TaggedError<SubmissionNotFound>()(
  "SubmissionNotFound",
  {},
  { httpApiStatus: 404 },
) {}
