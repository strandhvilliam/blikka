import * as Schema from "effect/Schema";
import { Timestamps, UUID } from "../kit/schemas.ts";

export const RoundTarget = Schema.Literals(["photo", "series"]);

export type RoundTarget = typeof RoundTarget.Type;

export const RoundSplitBy = Schema.Literals(["none", "topic", "class", "division"]);

export type RoundSplitBy = typeof RoundSplitBy.Type;

export const RoundRanking = Schema.Literals(["none", "favorite", "ranked"]);

export type RoundRanking = typeof RoundRanking.Type;

export const VoterKind = Schema.Literals(["jury", "participants"]);

export type VoterKind = typeof VoterKind.Type;

export const ShortlistSize = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(100));

export const Round = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  target: RoundTarget,
  split_by: RoundSplitBy,
  voters: VoterKind,
  shortlist_size: Schema.Int,
  ranking: RoundRanking,
  topic_id: Schema.NullOr(Schema.String),
  class_id: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  source_round_id: Schema.NullOr(Schema.String),
  entry_ids: Schema.NullOr(Schema.Array(Schema.String)),
  opens_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
  entries: Schema.Int,
  voted: Schema.Int,
  ...Timestamps,
}).annotate({ identifier: "Round" });

export type Round = typeof Round.Type;

export const RoundCreate = Schema.Struct({
  competition_id: UUID,
  target: Schema.optionalKey(RoundTarget),
  split_by: Schema.optionalKey(RoundSplitBy),
  voters: VoterKind,
  shortlist_size: ShortlistSize,
  ranking: Schema.optionalKey(RoundRanking),
  topic_id: Schema.optionalKey(Schema.NullOr(UUID)),
  class_id: Schema.optionalKey(Schema.NullOr(UUID)),
  division_id: Schema.optionalKey(Schema.NullOr(UUID)),
  source_round_id: Schema.optionalKey(UUID),
  entry_ids: Schema.optionalKey(Schema.Array(UUID).check(Schema.isMinLength(1), Schema.isMaxLength(1000))),
  open: Schema.optionalKey(Schema.Boolean),
  opens_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
  closes_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
}).annotate({ identifier: "RoundCreate" });

export type RoundCreate = typeof RoundCreate.Type;

export const RoundBatchItem = Schema.Struct({
  target: Schema.optionalKey(RoundTarget),
  split_by: Schema.optionalKey(RoundSplitBy),
  voters: VoterKind,
  shortlist_size: ShortlistSize,
  ranking: Schema.optionalKey(RoundRanking),
}).annotate({ identifier: "RoundBatchItem" });

export type RoundBatchItem = typeof RoundBatchItem.Type;

export const RoundBatchCreate = Schema.Struct({
  competition_id: UUID,
  rounds: Schema.Array(RoundBatchItem).check(Schema.isMinLength(1), Schema.isMaxLength(200)),
}).annotate({ identifier: "RoundBatchCreate" });

export type RoundBatchCreate = typeof RoundBatchCreate.Type;

export const RoundBatchResult = Schema.Struct({
  items: Schema.Array(Round),
}).annotate({ identifier: "RoundBatchResult" });

export type RoundBatchResult = typeof RoundBatchResult.Type;

export const RoundUpdate = Schema.Struct({
  target: Schema.optionalKey(RoundTarget),
  split_by: Schema.optionalKey(RoundSplitBy),
  voters: Schema.optionalKey(VoterKind),
  shortlist_size: Schema.optionalKey(ShortlistSize),
  ranking: Schema.optionalKey(RoundRanking),
  opens_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
  closes_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
}).annotate({ identifier: "RoundUpdate" });

export type RoundUpdate = typeof RoundUpdate.Type;

export const RoundOpen = Schema.Struct({
  closes_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
}).annotate({ identifier: "RoundOpen" });

export const ResultJurorVote = Schema.Struct({
  juror_id: Schema.String,
  juror_name: Schema.String,
  rank: Schema.NullOr(Schema.Int),
  note: Schema.NullOr(Schema.String),
}).annotate({ identifier: "ResultJurorVote" });

export type ResultJurorVote = typeof ResultJurorVote.Type;

export const Result = Schema.Struct({
  entry_id: Schema.String,
  number: Schema.Int,
  participant_id: Schema.String,
  participant_first_name: Schema.String,
  participant_last_name: Schema.String,
  submission_id: Schema.NullOr(Schema.String),
  topic_id: Schema.NullOr(Schema.String),
  topic_name: Schema.NullOr(Schema.String),
  topic_position: Schema.NullOr(Schema.Int),
  class_id: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  photo_count: Schema.Int,
  picks: Schema.Int,
  top_picks: Schema.Int,
  juror_votes: Schema.Array(ResultJurorVote),
}).annotate({ identifier: "Result" });

export type Result = typeof Result.Type;

export class RoundNotFound extends Schema.TaggedError<RoundNotFound>()("RoundNotFound", {}, { httpApiStatus: 404 }) {}

export class RoundStarted extends Schema.TaggedError<RoundStarted>()("RoundStarted", {}, { httpApiStatus: 409 }) {}

export class RoundHasNoEntries extends Schema.TaggedError<RoundHasNoEntries>()(
  "RoundHasNoEntries",
  {},
  { httpApiStatus: 409 },
) {}

export const RoundEntriesInvalidReason = Schema.Literals([
  "source_and_entries_mismatch",
  "source_with_split",
  "multiple_slice_refs",
  "filters_without_source",
  "entry_not_in_source",
  "series_with_topic",
  "source_target_mismatch",
  "ranking_requires_multiple_picks",
]);

export class RoundEntriesInvalid extends Schema.TaggedError<RoundEntriesInvalid>()(
  "RoundEntriesInvalid",
  { reason: RoundEntriesInvalidReason },
  { httpApiStatus: 400 },
) {}

export class RoundWindowInvalid extends Schema.TaggedError<RoundWindowInvalid>()(
  "RoundWindowInvalid",
  {},
  { httpApiStatus: 400 },
) {}
