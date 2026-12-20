import { ValidationStatus } from "@blikka/photos/validate";
import * as Schema from "effect/Schema";
import { Email, LongText, PageQuery, Pagination, Reference, ShortName, Timestamps, UUID } from "../kit/schemas.ts";
import { defineSorting } from "../kit/sorting.ts";

export { Reference, ValidationStatus };

export const ParticipantName = ShortName;
export const ParticipantEmail = Email;
export const ParticipantNote = LongText;

export const ParticipantStatus = Schema.Literals(["not_registered", "not_started", "working", "finished"]);

export type ParticipantStatus = typeof ParticipantStatus.Type;

export const Participant = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  first_name: Schema.String,
  last_name: Schema.String,
  email: Schema.String,
  class_id: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  reference: Schema.Int,
  signed_in: Schema.Boolean,
  registered_at: Schema.NullOr(Schema.Date),
  terms_accepted_at: Schema.NullOr(Schema.Date),
  organizer_terms_version: Schema.NullOr(Schema.Int),
  platform_terms_version: Schema.NullOr(Schema.String),
  ...Timestamps,
  submissions: Schema.Int,
  // Each topic in their class, in order, as the participant's own page decides it.
  topics: Schema.Array(Schema.Literals(["done", "open", "locked", "missed"])),
  // The soonest an open topic closes for them.
  open_until: Schema.NullOr(Schema.Date),
  last_submitted_at: Schema.NullOr(Schema.Date),
  status: ParticipantStatus,
  validation_status: ValidationStatus,
  validation_flag_count: Schema.Int,
  note: Schema.String,
  note_updated_at: Schema.NullOr(Schema.Date),
  note_updated_by: Schema.NullOr(Schema.String),
}).annotate({ identifier: "Participant" });

export type Participant = typeof Participant.Type;

export const participantSorting = defineSorting(["reference", "name", "topics", "last_submitted_at"] as const);

export const ParticipantSorting = participantSorting.schema;

export type ParticipantSorting = typeof ParticipantSorting.Type;

const GroupFilter = Schema.Union([UUID, Schema.Literal("none")]);

export const ParticipantListQuery = Schema.Struct({
  competition_id: UUID,
  ...PageQuery,
  query: Schema.optionalKey(Schema.String),
  status: Schema.optionalKey(ParticipantStatus),
  validation_status: Schema.optionalKey(ValidationStatus),
  class_id: Schema.optionalKey(GroupFilter),
  division_id: Schema.optionalKey(GroupFilter),
  sorting: Schema.optionalKey(ParticipantSorting),
});

export type ParticipantListQuery = typeof ParticipantListQuery.Type;

export const ParticipantList = Schema.Struct({
  items: Schema.Array(Participant),
  pagination: Pagination,
  statuses: Schema.Struct({
    not_registered: Schema.Int,
    not_started: Schema.Int,
    working: Schema.Int,
    finished: Schema.Int,
  }),
  validation_statuses: Schema.Struct({
    none: Schema.Int,
    passed: Schema.Int,
    unverified: Schema.Int,
    flagged: Schema.Int,
  }),
}).annotate({ identifier: "ParticipantList" });

export type ParticipantList = typeof ParticipantList.Type;

export const ParticipantCreate = Schema.Struct({
  competition_id: UUID,
  first_name: ParticipantName,
  last_name: ParticipantName,
  email: ParticipantEmail,
  reference: Schema.optionalKey(Reference),
  class_id: Schema.optionalKey(Schema.NullOr(UUID)),
  division_id: Schema.optionalKey(Schema.NullOr(UUID)),
}).annotate({ identifier: "ParticipantCreate" });

export type ParticipantCreate = typeof ParticipantCreate.Type;

export const ParticipantUpdate = Schema.Struct({
  reference: Schema.optionalKey(Reference),
  note: Schema.optionalKey(ParticipantNote),
}).annotate({ identifier: "ParticipantUpdate" });

export type ParticipantUpdate = typeof ParticipantUpdate.Type;

export class ReferenceRequired extends Schema.TaggedError<ReferenceRequired>()(
  "ReferenceRequired",
  {},
  { httpApiStatus: 400 },
) {}

export class ReferenceTaken extends Schema.TaggedError<ReferenceTaken>()(
  "ReferenceTaken",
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

export class ParticipantSignedIn extends Schema.TaggedError<ParticipantSignedIn>()(
  "ParticipantSignedIn",
  {},
  { httpApiStatus: 409 },
) {}

export class ParticipantNotRegistered extends Schema.TaggedError<ParticipantNotRegistered>()(
  "ParticipantNotRegistered",
  {},
  { httpApiStatus: 409 },
) {}
