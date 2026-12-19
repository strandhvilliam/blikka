import * as Schema from "effect/Schema";
import { LongText } from "../kit/schemas.ts";
import { RoundRules, RoundTarget } from "../rounds/schemas.ts";

export const Ballot = Schema.Struct({
  id: Schema.String,
  round_id: Schema.String,
  round_name: Schema.String,
  target: RoundTarget,
  rules: RoundRules,
  topic_id: Schema.NullOr(Schema.String),
  topic_name: Schema.NullOr(Schema.String),
  topic_position: Schema.NullOr(Schema.Int),
  class_id: Schema.NullOr(Schema.String),
  class_name: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  division_name: Schema.NullOr(Schema.String),
  juror_note: Schema.NullOr(Schema.String),
  opens_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
  competition_id: Schema.String,
  competition_name: Schema.String,
  time_zone: Schema.String,
  votes: Schema.Int,
  submitted_at: Schema.NullOr(Schema.Date),
}).annotate({ identifier: "Ballot" });

export type Ballot = typeof Ballot.Type;

export const BallotPhoto = Schema.Struct({
  submission_id: Schema.String,
  topic_name: Schema.String,
  topic_position: Schema.Int,
}).annotate({ identifier: "BallotPhoto" });

export type BallotPhoto = typeof BallotPhoto.Type;

export const BallotEntry = Schema.Struct({
  id: Schema.String,
  number: Schema.Int,
  photos: Schema.Array(BallotPhoto),
}).annotate({ identifier: "BallotEntry" });

export type BallotEntry = typeof BallotEntry.Type;

export const Vote = Schema.Struct({
  entry_id: Schema.String,
  value: Schema.Int,
  favorite: Schema.Boolean,
  note: Schema.NullOr(Schema.String),
}).annotate({ identifier: "Vote" });

export type Vote = typeof Vote.Type;

export const BallotDetail = Schema.Struct({
  ballot: Ballot,
  entries: Schema.Array(BallotEntry),
  votes: Schema.Array(Vote),
}).annotate({ identifier: "BallotDetail" });

export type BallotDetail = typeof BallotDetail.Type;

export const VoteInput = Schema.Struct({
  value: Schema.optionalKey(Schema.Int),
  favorite: Schema.optionalKey(Schema.Boolean),
  note: Schema.optionalKey(Schema.NullOr(LongText)),
}).annotate({ identifier: "VoteInput" });

export type VoteInput = typeof VoteInput.Type;

export class BallotNotFound extends Schema.TaggedError<BallotNotFound>()(
  "BallotNotFound",
  {},
  { httpApiStatus: 404 },
) {}

export class RoundNotOpen extends Schema.TaggedError<RoundNotOpen>()("RoundNotOpen", {}, { httpApiStatus: 409 }) {}

export class BallotSubmitted extends Schema.TaggedError<BallotSubmitted>()(
  "BallotSubmitted",
  {},
  { httpApiStatus: 409 },
) {}

export class EntryNotFound extends Schema.TaggedError<EntryNotFound>()("EntryNotFound", {}, { httpApiStatus: 404 }) {}

export class VoteLimitReached extends Schema.TaggedError<VoteLimitReached>()(
  "VoteLimitReached",
  {},
  { httpApiStatus: 409 },
) {}

export const VoteInvalidReason = Schema.Literals(["value_required", "value_out_of_range", "favorite_not_allowed"]);

export class VoteInvalid extends Schema.TaggedError<VoteInvalid>()(
  "VoteInvalid",
  { reason: VoteInvalidReason },
  { httpApiStatus: 400 },
) {}
