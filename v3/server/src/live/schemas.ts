import * as Schema from "effect/Schema";

export const LiveCompetition = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  name: Schema.String,
  description: Schema.String,
  organization_name: Schema.String,
  topic_count: Schema.Int,
  time_zone: Schema.String,
  opens_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
  reference_prefix: Schema.NullOr(Schema.String),
  reference_digits: Schema.NullOr(Schema.Int),
  reference_mode: Schema.Literals(["assigned", "typed"]),
  classes: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, description: Schema.String })),
  divisions: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
});

export type LiveCompetition = typeof LiveCompetition.Type;

export const LiveParticipant = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  first_name: Schema.String,
  last_name: Schema.String,
  email: Schema.String,
  class_id: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  reference: Schema.Int,
  created_at: Schema.Date,
  // Registered with an account, whose email it keeps.
  signed_in: Schema.Boolean,
  // An organizer added the row before the participant registered with it, and set its email, class and division.
  added_in_advance: Schema.Boolean,
});

export type LiveParticipant = typeof LiveParticipant.Type;

export const LiveTopic = Schema.Struct({
  id: Schema.String,
  position: Schema.Int,
  name: Schema.NullOr(Schema.String),
  status: Schema.Literals(["done", "open", "locked", "missed"]),
  opens_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
});

export type LiveTopic = typeof LiveTopic.Type;

export const LiveSubmission = Schema.Struct({
  id: Schema.String,
  participant_id: Schema.String,
  topic_id: Schema.String,
  created_at: Schema.Date,
  updated_at: Schema.Date,
});

export type LiveSubmission = typeof LiveSubmission.Type;

export class TopicNotOpen extends Schema.TaggedError<TopicNotOpen>()("TopicNotOpen", {}, { httpApiStatus: 409 }) {}

export const ParticipantName = Schema.Trim.check(Schema.isNonEmpty(), Schema.isMaxLength(100));
export const ParticipantEmail = Schema.Trim.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/), Schema.isMaxLength(254));

export class GuestDetailsRequired extends Schema.TaggedError<GuestDetailsRequired>()(
  "GuestDetailsRequired",
  {},
  { httpApiStatus: 400 },
) {}

export class ClassRequired extends Schema.TaggedError<ClassRequired>()("ClassRequired", {}, { httpApiStatus: 400 }) {}

export class DivisionRequired extends Schema.TaggedError<DivisionRequired>()(
  "DivisionRequired",
  {},
  { httpApiStatus: 400 },
) {}

// added: an organizer added someone with this number in advance, and they haven't registered yet.
export const ReferenceState = Schema.Struct({ state: Schema.Literals(["free", "added", "registered"]) });

export type ReferenceState = typeof ReferenceState.Type;

// The number and email someone gave don't belong to the same row an organizer added in advance.
export class RegistrationMismatch extends Schema.TaggedError<RegistrationMismatch>()(
  "RegistrationMismatch",
  {},
  { httpApiStatus: 409 },
) {}

export class ReferenceRequired extends Schema.TaggedError<ReferenceRequired>()(
  "ReferenceRequired",
  {},
  { httpApiStatus: 400 },
) {}

export class RegistrationClosed extends Schema.TaggedError<RegistrationClosed>()(
  "RegistrationClosed",
  {},
  { httpApiStatus: 409 },
) {}

export class AlreadyRegistered extends Schema.TaggedError<AlreadyRegistered>()(
  "AlreadyRegistered",
  {},
  { httpApiStatus: 409 },
) {}

export class ParticipantNotFound extends Schema.TaggedError<ParticipantNotFound>()(
  "ParticipantNotFound",
  {},
  { httpApiStatus: 404 },
) {}

// A change to a part of a registration the participant can't change any more: the class after an upload, the email of
// an account, or what an organizer set; or removing an entry with photos in or one an organizer added.
export class EntryLocked extends Schema.TaggedError<EntryLocked>()("EntryLocked", {}, { httpApiStatus: 409 }) {}
