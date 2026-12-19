import * as Schema from "effect/Schema";
import { ShortName, Timestamps, UUID } from "../kit/schemas.ts";

export const RoundTarget = Schema.Literals(["photo", "series"]);

export type RoundTarget = typeof RoundTarget.Type;

export const RoundSplitBy = Schema.Literals(["none", "topic", "class", "division"]);

export type RoundSplitBy = typeof RoundSplitBy.Type;

export const PickRules = Schema.Struct({
  method: Schema.Literal("pick"),
  max_votes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(100)),
  favorite: Schema.Boolean,
}).annotate({ identifier: "PickRules" });

export const RatingRules = Schema.Struct({
  method: Schema.Literal("rating"),
  scale: Schema.Literals([5, 10]),
  favorite: Schema.Boolean,
}).annotate({ identifier: "RatingRules" });

export const RoundRules = Schema.Union([PickRules, RatingRules]);

export type RoundRules = typeof RoundRules.Type;

export const VoterKind = Schema.Literals(["jury", "participants"]);

export type VoterKind = typeof VoterKind.Type;

export const Round = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  target: RoundTarget,
  split_by: RoundSplitBy,
  rules: RoundRules,
  voters: VoterKind,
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

export const RoundName = ShortName;

export const RoundCreate = Schema.Struct({
  competition_id: UUID,
  name: RoundName,
  target: Schema.optionalKey(RoundTarget),
  split_by: Schema.optionalKey(RoundSplitBy),
  rules: RoundRules,
  voters: VoterKind,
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
  name: RoundName,
  target: Schema.optionalKey(RoundTarget),
  split_by: Schema.optionalKey(RoundSplitBy),
  rules: RoundRules,
  voters: VoterKind,
  topic_id: Schema.optionalKey(Schema.NullOr(UUID)),
  class_id: Schema.optionalKey(Schema.NullOr(UUID)),
  division_id: Schema.optionalKey(Schema.NullOr(UUID)),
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
  name: Schema.optionalKey(RoundName),
  target: Schema.optionalKey(RoundTarget),
  split_by: Schema.optionalKey(RoundSplitBy),
  rules: Schema.optionalKey(RoundRules),
  voters: Schema.optionalKey(VoterKind),
  topic_id: Schema.optionalKey(Schema.NullOr(UUID)),
  class_id: Schema.optionalKey(Schema.NullOr(UUID)),
  division_id: Schema.optionalKey(Schema.NullOr(UUID)),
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
  value: Schema.Int,
  favorite: Schema.Boolean,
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
  votes: Schema.Int,
  favorites: Schema.Int,
  average: Schema.NullOr(Schema.Finite),
  rank: Schema.Int,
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

export class SourceRoundNotClosed extends Schema.TaggedError<SourceRoundNotClosed>()(
  "SourceRoundNotClosed",
  {},
  { httpApiStatus: 409 },
) {}

export const RoundEntriesInvalidReason = Schema.Literals([
  "source_and_entries_mismatch",
  "source_with_filters",
  "entry_not_in_source",
  "series_with_topic",
  "split_with_same_filter",
  "source_target_mismatch",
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
