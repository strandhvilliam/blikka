import * as Schema from "effect/Schema";
import { LongText, UUID } from "../kit/schemas.ts";
import { RoundRanking, RoundScope, RoundStatus, RoundTarget, VoterKind } from "../rounds/schemas.ts";

export const BallotIneligibleReason = Schema.Literals(["finalist"]);

export type BallotIneligibleReason = typeof BallotIneligibleReason.Type;

export const Ballot = Schema.Struct({
  id: Schema.String,
  round_id: Schema.String,
  name: Schema.String,
  status: RoundStatus,
  target: RoundTarget,
  scope: RoundScope,
  voters: VoterKind,
  shortlist_size: Schema.Int,
  ranking: RoundRanking,
  topic_id: Schema.NullOr(Schema.String),
  topic_name: Schema.NullOr(Schema.String),
  topic_position: Schema.NullOr(Schema.Int),
  class_id: Schema.NullOr(Schema.String),
  class_name: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  division_name: Schema.NullOr(Schema.String),
  opened_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
  closed_at: Schema.NullOr(Schema.Date),
  competition_id: Schema.String,
  competition_name: Schema.String,
  time_zone: Schema.String,
  votes: Schema.Int,
  submitted_at: Schema.NullOr(Schema.Date),
  ineligible_reason: Schema.NullOr(BallotIneligibleReason),
}).annotate({ identifier: "Ballot" });

export type Ballot = typeof Ballot.Type;

export const BallotPhoto = Schema.Struct({
  submission_id: Schema.String,
  topic_name: Schema.String,
  topic_position: Schema.Int,
  thumb_url: Schema.NullOr(Schema.String),
  view_url: Schema.NullOr(Schema.String),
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
  rank: Schema.NullOr(Schema.Int),
  note: Schema.NullOr(Schema.String),
}).annotate({ identifier: "Vote" });

export type Vote = typeof Vote.Type;

export const BallotStar = Schema.Struct({
  entry_id: Schema.String,
  stars: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(5)),
}).annotate({ identifier: "BallotStar" });

export type BallotStar = typeof BallotStar.Type;

export const BallotDetail = Schema.Struct({
  ballot: Ballot,
  entries: Schema.Array(BallotEntry),
  votes: Schema.Array(Vote),
  stars: Schema.Array(BallotStar),
}).annotate({ identifier: "BallotDetail" });

export type BallotDetail = typeof BallotDetail.Type;

export const VoteInput = Schema.Struct({
  favorite: Schema.optionalKey(Schema.Boolean),
  note: Schema.optionalKey(Schema.NullOr(LongText)),
}).annotate({ identifier: "VoteInput" });

export type VoteInput = typeof VoteInput.Type;

export const VoteOrderInput = Schema.Struct({
  entry_ids: Schema.Array(UUID).check(Schema.isMaxLength(100)),
}).annotate({ identifier: "VoteOrderInput" });

export type VoteOrderInput = typeof VoteOrderInput.Type;

export const VoteList = Schema.Struct({
  items: Schema.Array(Vote),
}).annotate({ identifier: "VoteList" });

export type VoteList = typeof VoteList.Type;

export const StarInput = Schema.Struct({
  stars: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(5)),
}).annotate({ identifier: "StarInput" });

export type StarInput = typeof StarInput.Type;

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

export class BallotIneligible extends Schema.TaggedError<BallotIneligible>()(
  "BallotIneligible",
  { reason: BallotIneligibleReason },
  { httpApiStatus: 409 },
) {}

export const BallotIncompleteReason = Schema.Literals(["shortlist_incomplete", "favorite_required"]);

export class BallotIncomplete extends Schema.TaggedError<BallotIncomplete>()(
  "BallotIncomplete",
  {
    reason: BallotIncompleteReason,
    picked: Schema.Int,
    required: Schema.Int,
  },
  { httpApiStatus: 409 },
) {}

export class EntryNotFound extends Schema.TaggedError<EntryNotFound>()("EntryNotFound", {}, { httpApiStatus: 404 }) {}

export class VoteLimitReached extends Schema.TaggedError<VoteLimitReached>()(
  "VoteLimitReached",
  {},
  { httpApiStatus: 409 },
) {}

export const VoteInvalidReason = Schema.Literals([
  "favorite_not_allowed",
  "ranking_not_allowed",
  "order_mismatch",
  "stars_not_allowed",
]);

export class VoteInvalid extends Schema.TaggedError<VoteInvalid>()(
  "VoteInvalid",
  { reason: VoteInvalidReason },
  { httpApiStatus: 400 },
) {}
