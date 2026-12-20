import * as Schema from "effect/Schema";
import { Email, ShortName, Timestamps, UUID } from "../kit/schemas.ts";
import { RoundRanking, RoundStatus, RoundTarget } from "../rounds/schemas.ts";

export const JurorRoundSummary = Schema.Struct({
  round_id: Schema.String,
  round_name: Schema.String,
  status: RoundStatus,
  target: RoundTarget,
  shortlist_size: Schema.Int,
  ranking: RoundRanking,
  votes: Schema.Int,
  submitted_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
}).annotate({ identifier: "JurorRoundSummary" });

export type JurorRoundSummary = typeof JurorRoundSummary.Type;

export const Juror = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  email: Schema.NullOr(Schema.String),
  invited_at: Schema.NullOr(Schema.Date),
  last_seen_at: Schema.NullOr(Schema.Date),
  rounds: Schema.Array(JurorRoundSummary),
  ...Timestamps,
}).annotate({ identifier: "Juror" });

export type Juror = typeof Juror.Type;

export const JurorCreate = Schema.Struct({
  competition_id: UUID,
  name: ShortName,
  email: Schema.optionalKey(Schema.NullOr(Email)),
  round_ids: Schema.optionalKey(Schema.Array(UUID).check(Schema.isMaxLength(200))),
}).annotate({ identifier: "JurorCreate" });

export type JurorCreate = typeof JurorCreate.Type;

export const JurorUpdate = Schema.Struct({
  name: Schema.optionalKey(ShortName),
  email: Schema.optionalKey(Schema.NullOr(Email)),
  round_ids: Schema.optionalKey(Schema.Array(UUID).check(Schema.isMaxLength(200))),
}).annotate({ identifier: "JurorUpdate" });

export type JurorUpdate = typeof JurorUpdate.Type;

export const JurorWithToken = Schema.Struct({
  juror: Juror,
  token: Schema.String,
}).annotate({ identifier: "JurorWithToken" });

export type JurorWithToken = typeof JurorWithToken.Type;

export const JurorVoteEntry = Schema.Struct({
  round_id: Schema.String,
  round_name: Schema.String,
  target: RoundTarget,
  ranking: RoundRanking,
  entry_id: Schema.String,
  entry_number: Schema.Int,
  submission_id: Schema.NullOr(Schema.String),
  participant_id: Schema.String,
  participant_first_name: Schema.String,
  participant_last_name: Schema.String,
  participant_reference: Schema.Int,
  thumb_url: Schema.NullOr(Schema.String),
  view_url: Schema.NullOr(Schema.String),
  rank: Schema.NullOr(Schema.Int),
  note: Schema.NullOr(Schema.String),
}).annotate({ identifier: "JurorVoteEntry" });

export type JurorVoteEntry = typeof JurorVoteEntry.Type;

export const JurorVoteList = Schema.Struct({
  items: Schema.Array(JurorVoteEntry),
}).annotate({ identifier: "JurorVoteList" });

export type JurorVoteList = typeof JurorVoteList.Type;

export class JurorNotFound extends Schema.TaggedError<JurorNotFound>()("JurorNotFound", {}, { httpApiStatus: 404 }) {}

export class NotJuryRound extends Schema.TaggedError<NotJuryRound>()("NotJuryRound", {}, { httpApiStatus: 409 }) {}

export class JurorAlreadyInvited extends Schema.TaggedError<JurorAlreadyInvited>()(
  "JurorAlreadyInvited",
  {},
  { httpApiStatus: 409 },
) {}
