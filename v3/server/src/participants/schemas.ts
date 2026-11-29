import * as Schema from "effect/Schema";
import { ParticipantEmail, ParticipantName } from "../live/schemas.ts";
import { PageQuery, Pagination } from "../pagination.ts";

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
  created_at: Schema.Date,
  submissions: Schema.Int,
  // Each topic in their class, in order, as the participant's own page decides it.
  topics: Schema.Array(Schema.Literals(["done", "open", "locked", "missed"])),
  // The soonest an open topic closes for them.
  open_until: Schema.NullOr(Schema.Date),
  last_submitted_at: Schema.NullOr(Schema.Date),
  status: ParticipantStatus,
});

export type Participant = typeof Participant.Type;

const sortKeys = ["reference", "name", "topics", "last_submitted_at"] as const;

export type ParticipantSortKey = (typeof sortKeys)[number];

export const ParticipantSorting = Schema.Literals([...sortKeys, ...sortKeys.map((key) => `-${key}` as const)]);

export type ParticipantSorting = typeof ParticipantSorting.Type;

const Id = Schema.String.check(Schema.isUUID());

const GroupFilter = Schema.Union([Id, Schema.Literal("none")]);

export const ParticipantListQuery = Schema.Struct({
  competition_id: Id,
  ...PageQuery,
  query: Schema.optionalKey(Schema.String),
  status: Schema.optionalKey(ParticipantStatus),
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
});

export type ParticipantList = typeof ParticipantList.Type;

export const Reference = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(999_999_999));

export const ParticipantCreate = Schema.Struct({
  competition_id: Schema.String.check(Schema.isUUID()),
  first_name: ParticipantName,
  last_name: ParticipantName,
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
