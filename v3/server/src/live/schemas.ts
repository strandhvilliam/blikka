import { PhotoExif, ValidationRules } from "@blikka/photos/validate";
import * as Schema from "effect/Schema";
import { DivisionIcon } from "../divisions/schemas.ts";
import { Timestamps } from "../kit/schemas.ts";

export {
  AlreadyRegistered,
  ParticipantEmail,
  ParticipantName,
  ParticipantNotFound,
  ReferenceRequired,
} from "../participants/schemas.ts";

export const LiveSponsor = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  website_url: Schema.NullOr(Schema.String),
  logo_url: Schema.NullOr(Schema.String),
  dark_logo_url: Schema.NullOr(Schema.String),
  label: Schema.String,
  featured: Schema.Boolean,
  show_on_welcome: Schema.Boolean,
  show_on_finished: Schema.Boolean,
  show_on_portal: Schema.Boolean,
}).annotate({ identifier: "LiveSponsor" });

export type LiveSponsor = typeof LiveSponsor.Type;

export const LiveTopicSponsor = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  website_url: Schema.NullOr(Schema.String),
  logo_url: Schema.NullOr(Schema.String),
  dark_logo_url: Schema.NullOr(Schema.String),
}).annotate({ identifier: "LiveTopicSponsor" });

export type LiveTopicSponsor = typeof LiveTopicSponsor.Type;

export const LiveEventOrganization = Schema.Struct({
  name: Schema.String,
  avatar_url: Schema.NullOr(Schema.String),
}).annotate({ identifier: "LiveEventOrganization" });

export type LiveEventOrganization = typeof LiveEventOrganization.Type;

export const LiveOrganization = Schema.Struct({
  name: Schema.String,
  avatar_url: Schema.NullOr(Schema.String),
  social_avatar_url: Schema.NullOr(Schema.String),
}).annotate({ identifier: "LiveOrganization" });

export type LiveOrganization = typeof LiveOrganization.Type;

export const LiveTerms = Schema.Struct({
  version: Schema.Int,
  content_en: Schema.String,
  content_sv: Schema.String,
  updated_at: Schema.Date,
}).annotate({ identifier: "LiveTerms" });

export type LiveTerms = typeof LiveTerms.Type;

export const LiveCompetition = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  name: Schema.String,
  description: Schema.String,
  organization: LiveOrganization,
  topic_count: Schema.Int,
  time_zone: Schema.String,
  opens_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
  reference_prefix: Schema.NullOr(Schema.String),
  reference_digits: Schema.NullOr(Schema.Int),
  reference_mode: Schema.Literals(["assigned", "typed"]),
  validation_rules: ValidationRules,
  classes: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, description: Schema.String })),
  divisions: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, icon: DivisionIcon })),
  sponsors: Schema.Array(LiveSponsor),
  terms: Schema.NullOr(LiveTerms),
}).annotate({ identifier: "LiveCompetition" });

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
  ...Timestamps,
  // Registered with an account, whose email it keeps.
  signed_in: Schema.Boolean,
  // An organizer added the row before the participant registered with it, and set its email, class and division.
  added_in_advance: Schema.Boolean,
}).annotate({ identifier: "LiveParticipant" });

export type LiveParticipant = typeof LiveParticipant.Type;

// One event the caller has joined, enough to list it and open it. Photos stay on the event page.
export const LiveEvent = Schema.Struct({
  participant_id: Schema.String,
  competition_id: Schema.String,
  slug: Schema.String,
  name: Schema.String,
  organization: LiveEventOrganization,
  time_zone: Schema.String,
  opens_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
  submission_count: Schema.Int,
}).annotate({ identifier: "LiveEvent" });

export type LiveEvent = typeof LiveEvent.Type;

export const LiveTopicPhoto = Schema.Struct({
  id: Schema.String,
  thumb_url: Schema.String,
  view_url: Schema.String,
  content_type: Schema.String,
  byte_size: Schema.Int,
  etag: Schema.String,
  header_hash: Schema.NullOr(Schema.String),
  exif: Schema.NullOr(PhotoExif),
}).annotate({ identifier: "LiveTopicPhoto" });

export type LiveTopicPhoto = typeof LiveTopicPhoto.Type;

export const LiveTopic = Schema.Struct({
  id: Schema.String,
  position: Schema.Int,
  name: Schema.NullOr(Schema.String),
  status: Schema.Literals(["done", "open", "locked", "missed"]),
  opens_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
  photo: Schema.optionalKey(Schema.NullOr(LiveTopicPhoto)),
  sponsor: Schema.optionalKey(Schema.NullOr(LiveTopicSponsor)),
}).annotate({ identifier: "LiveTopic" });

export type LiveTopic = typeof LiveTopic.Type;

export const LiveSubmission = Schema.Struct({
  id: Schema.String,
  participant_id: Schema.String,
  topic_id: Schema.String,
  created_at: Schema.Date,
  updated_at: Schema.Date,
}).annotate({ identifier: "LiveSubmission" });

export type LiveSubmission = typeof LiveSubmission.Type;

export class TopicNotOpen extends Schema.TaggedError<TopicNotOpen>()("TopicNotOpen", {}, { httpApiStatus: 409 }) {}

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
export const ReferenceState = Schema.Struct({ state: Schema.Literals(["free", "added", "registered"]) }).annotate({
  identifier: "ReferenceState",
});

export type ReferenceState = typeof ReferenceState.Type;

// The number and email someone gave don't belong to the same row an organizer added in advance.
export class RegistrationMismatch extends Schema.TaggedError<RegistrationMismatch>()(
  "RegistrationMismatch",
  {},
  { httpApiStatus: 409 },
) {}

export class RegistrationClosed extends Schema.TaggedError<RegistrationClosed>()(
  "RegistrationClosed",
  {},
  { httpApiStatus: 409 },
) {}

export const EntryLockedReason = Schema.Literals(["signed_in", "added_in_advance", "has_submissions"]);

// A change to a part of a registration the participant can't change any more: the class after an upload, the email of
// an account, or what an organizer set; or removing an entry with photos in or one an organizer added.
export class EntryLocked extends Schema.TaggedError<EntryLocked>()(
  "EntryLocked",
  { reason: EntryLockedReason },
  { httpApiStatus: 409 },
) {}

export const LiveGuestRedeem = Schema.Struct({
  competition_id: Schema.String,
  competition_slug: Schema.String,
  participant: LiveParticipant,
}).annotate({ identifier: "LiveGuestRedeem" });

export type LiveGuestRedeem = typeof LiveGuestRedeem.Type;

export class InvalidGuestLink extends Schema.TaggedError<InvalidGuestLink>()(
  "InvalidGuestLink",
  {},
  { httpApiStatus: 404 },
) {}
