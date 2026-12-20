import * as Schema from "effect/Schema";
import { ShortName, Timestamps, UUID } from "../kit/schemas.ts";

export const RoundStatus = Schema.Literals(["draft", "open", "closed"]);

export type RoundStatus = typeof RoundStatus.Type;

export const RoundTarget = Schema.Literals(["photo", "series"]);

export type RoundTarget = typeof RoundTarget.Type;

export const RoundScope = Schema.Literals(["all", "topic", "class", "custom"]);

export type RoundScope = typeof RoundScope.Type;

export const RoundRanking = Schema.Literals(["none", "favorite", "ranked"]);

export type RoundRanking = typeof RoundRanking.Type;

export const VoterKind = Schema.Literals(["jury", "participants"]);

export type VoterKind = typeof VoterKind.Type;

export const ShortlistSize = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(100));

export const RoundJurorSummary = Schema.Struct({
  juror_id: Schema.String,
  name: Schema.String,
  email: Schema.NullOr(Schema.String),
  last_seen_at: Schema.NullOr(Schema.Date),
  votes: Schema.Int,
  submitted_at: Schema.NullOr(Schema.Date),
}).annotate({ identifier: "RoundJurorSummary" });

export type RoundJurorSummary = typeof RoundJurorSummary.Type;

export const Round = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  position: Schema.Int,
  voters: VoterKind,
  status: RoundStatus,
  target: RoundTarget,
  scope: RoundScope,
  topic_id: Schema.NullOr(Schema.String),
  class_id: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  source_round_id: Schema.NullOr(Schema.String),
  shortlist_size: Schema.Int,
  ranking: RoundRanking,
  opened_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
  closed_at: Schema.NullOr(Schema.Date),
  entries: Schema.Int,
  eligible_voters: Schema.Int,
  voted: Schema.Int,
  jurors: Schema.Array(RoundJurorSummary),
  ...Timestamps,
}).annotate({ identifier: "Round" });

export type Round = typeof Round.Type;

export const RoundCreate = Schema.Struct({
  competition_id: UUID,
  name: ShortName,
  voters: VoterKind,
  scope: RoundScope,
  target: Schema.optionalKey(RoundTarget),
  topic_id: Schema.optionalKey(Schema.NullOr(UUID)),
  class_id: Schema.optionalKey(Schema.NullOr(UUID)),
  division_id: Schema.optionalKey(Schema.NullOr(UUID)),
  source_round_id: Schema.optionalKey(Schema.NullOr(UUID)),
  submission_ids: Schema.optionalKey(Schema.Array(UUID).check(Schema.isMinLength(1), Schema.isMaxLength(1000))),
  participant_ids: Schema.optionalKey(Schema.Array(UUID).check(Schema.isMinLength(1), Schema.isMaxLength(1000))),
  shortlist_size: ShortlistSize,
  ranking: Schema.optionalKey(RoundRanking),
  juror_ids: Schema.optionalKey(Schema.Array(UUID).check(Schema.isMaxLength(200))),
  open: Schema.optionalKey(Schema.Boolean),
  closes_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
}).annotate({ identifier: "RoundCreate" });

export type RoundCreate = typeof RoundCreate.Type;

export const RoundBatchItem = Schema.Struct({
  name: ShortName,
  voters: VoterKind,
  scope: Schema.Literals(["all", "topic", "class"]),
  target: Schema.optionalKey(RoundTarget),
  topic_id: Schema.optionalKey(Schema.NullOr(UUID)),
  class_id: Schema.optionalKey(Schema.NullOr(UUID)),
  division_id: Schema.optionalKey(Schema.NullOr(UUID)),
  shortlist_size: ShortlistSize,
  ranking: Schema.optionalKey(RoundRanking),
  juror_ids: Schema.optionalKey(Schema.Array(UUID).check(Schema.isMaxLength(200))),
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
  name: Schema.optionalKey(ShortName),
  position: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
  voters: Schema.optionalKey(VoterKind),
  scope: Schema.optionalKey(Schema.Literals(["all", "topic", "class"])),
  target: Schema.optionalKey(RoundTarget),
  topic_id: Schema.optionalKey(Schema.NullOr(UUID)),
  class_id: Schema.optionalKey(Schema.NullOr(UUID)),
  division_id: Schema.optionalKey(Schema.NullOr(UUID)),
  shortlist_size: Schema.optionalKey(ShortlistSize),
  ranking: Schema.optionalKey(RoundRanking),
  closes_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
}).annotate({ identifier: "RoundUpdate" });

export type RoundUpdate = typeof RoundUpdate.Type;

export const RoundOpen = Schema.Struct({
  closes_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
}).annotate({ identifier: "RoundOpen" });

export type RoundOpen = typeof RoundOpen.Type;

export const RoundJurorsUpdate = Schema.Struct({
  juror_ids: Schema.Array(UUID).check(Schema.isMaxLength(200)),
}).annotate({ identifier: "RoundJurorsUpdate" });

export type RoundJurorsUpdate = typeof RoundJurorsUpdate.Type;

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
  participant_reference: Schema.Int,
  submission_id: Schema.NullOr(Schema.String),
  topic_id: Schema.NullOr(Schema.String),
  topic_name: Schema.NullOr(Schema.String),
  topic_position: Schema.NullOr(Schema.Int),
  class_id: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  thumb_url: Schema.NullOr(Schema.String),
  view_url: Schema.NullOr(Schema.String),
  photo_count: Schema.Int,
  picks: Schema.Int,
  top_picks: Schema.Int,
  juror_votes: Schema.Array(ResultJurorVote),
}).annotate({ identifier: "Result" });

export type Result = typeof Result.Type;

export const RoundVoter = Schema.Struct({
  participant_id: Schema.String,
  first_name: Schema.String,
  last_name: Schema.String,
  reference: Schema.Int,
  voted_at: Schema.NullOr(Schema.Date),
}).annotate({ identifier: "RoundVoter" });

export type RoundVoter = typeof RoundVoter.Type;

export class RoundNotFound extends Schema.TaggedError<RoundNotFound>()("RoundNotFound", {}, { httpApiStatus: 404 }) {}

export class RoundEntryNotFound extends Schema.TaggedError<RoundEntryNotFound>()(
  "RoundEntryNotFound",
  {},
  { httpApiStatus: 404 },
) {}

export class RoundStarted extends Schema.TaggedError<RoundStarted>()("RoundStarted", {}, { httpApiStatus: 409 }) {}

export class RoundNotOpenError extends Schema.TaggedError<RoundNotOpenError>()(
  "RoundNotOpenError",
  {},
  { httpApiStatus: 409 },
) {}

export class RoundNotClosed extends Schema.TaggedError<RoundNotClosed>()(
  "RoundNotClosed",
  {},
  { httpApiStatus: 409 },
) {}

export class RoundHasNoEntries extends Schema.TaggedError<RoundHasNoEntries>()(
  "RoundHasNoEntries",
  {},
  { httpApiStatus: 409 },
) {}

export const RoundConfigInvalidReason = Schema.Literals([
  "ranking_requires_multiple_picks",
  "topic_required",
  "class_required",
  "custom_entries_required",
  "custom_entries_target_mismatch",
  "custom_entry_not_found",
  "scope_refs_mismatch",
  "jurors_not_allowed",
  "juror_not_found",
  "sync_not_allowed_for_custom",
]);

export class RoundConfigInvalid extends Schema.TaggedError<RoundConfigInvalid>()(
  "RoundConfigInvalid",
  { reason: RoundConfigInvalidReason },
  { httpApiStatus: 400 },
) {}

export class RoundWindowInvalid extends Schema.TaggedError<RoundWindowInvalid>()(
  "RoundWindowInvalid",
  {},
  { httpApiStatus: 400 },
) {}
