import * as Schema from "effect/Schema";

export const Participant = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  email: Schema.String,
  class_id: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  reference: Schema.Int,
  signed_in: Schema.Boolean,
  created_at: Schema.Date,
  submissions: Schema.Int,
});

export type Participant = typeof Participant.Type;

export const Reference = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(999_999_999));

export const ParticipantUpdate = Schema.Struct({
  reference: Schema.optionalKey(Reference),
});

export type ParticipantUpdate = typeof ParticipantUpdate.Type;

export class ReferenceTaken extends Schema.TaggedError<ReferenceTaken>()(
  "ReferenceTaken",
  {},
  { httpApiStatus: 409 },
) {}
