import * as Schema from "effect/Schema";
import { ParticipantEmail, ParticipantName } from "../live/schemas.ts";

export const Participant = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  email: Schema.String,
  class_id: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  reference: Schema.Int,
  signed_in: Schema.Boolean,
  registered_at: Schema.NullOr(Schema.Date),
  created_at: Schema.Date,
  submissions: Schema.Int,
  // Each topic in their class, in order, as the participant's own page decides it.
  topics: Schema.Array(Schema.Literals(["done", "open", "locked", "missed"])),
  // The soonest an open topic closes for them.
  open_until: Schema.NullOr(Schema.Date),
  last_submitted_at: Schema.NullOr(Schema.Date),
});

export type Participant = typeof Participant.Type;

export const Reference = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(999_999_999));

export const ParticipantCreate = Schema.Struct({
  competition_id: Schema.String.check(Schema.isUUID()),
  name: ParticipantName,
  email: ParticipantEmail,
  reference: Schema.optionalKey(Reference),
  class_id: Schema.optionalKey(Schema.NullOr(Schema.String.check(Schema.isUUID()))),
  division_id: Schema.optionalKey(Schema.NullOr(Schema.String.check(Schema.isUUID()))),
});

export type ParticipantCreate = typeof ParticipantCreate.Type;

export const ParticipantUpdate = Schema.Struct({
  reference: Schema.optionalKey(Reference),
});

export type ParticipantUpdate = typeof ParticipantUpdate.Type;

export class ReferenceTaken extends Schema.TaggedError<ReferenceTaken>()(
  "ReferenceTaken",
  {},
  { httpApiStatus: 409 },
) {}
