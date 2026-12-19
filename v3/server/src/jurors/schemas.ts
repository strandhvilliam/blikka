import * as Schema from "effect/Schema";
import { Email, LongText, ShortName, Timestamps, UUID } from "../kit/schemas.ts";
import { RoundTarget } from "../rounds/schemas.ts";

export const JurorAssignment = Schema.Struct({
  round_id: UUID,
  topic_id: Schema.optionalKey(Schema.NullOr(UUID)),
  class_id: Schema.optionalKey(Schema.NullOr(UUID)),
  division_id: Schema.optionalKey(Schema.NullOr(UUID)),
}).annotate({ identifier: "JurorAssignment" });

export type JurorAssignment = typeof JurorAssignment.Type;

export const JurorBallot = Schema.Struct({
  id: Schema.String,
  round_id: Schema.String,
  round_name: Schema.String,
  target: RoundTarget,
  topic_id: Schema.NullOr(Schema.String),
  class_id: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  votes: Schema.Int,
  submitted_at: Schema.NullOr(Schema.Date),
  created_at: Schema.Date,
}).annotate({ identifier: "JurorBallot" });

export type JurorBallot = typeof JurorBallot.Type;

export const Juror = Schema.Struct({
  id: Schema.String,
  competition_id: Schema.String,
  name: Schema.String,
  email: Schema.String,
  note: Schema.NullOr(Schema.String),
  expires_at: Schema.NullOr(Schema.Date),
  ballots: Schema.Array(JurorBallot),
  ...Timestamps,
}).annotate({ identifier: "Juror" });

export type Juror = typeof Juror.Type;

export const JurorCreate = Schema.Struct({
  competition_id: UUID,
  name: ShortName,
  email: Email,
  note: Schema.optionalKey(Schema.NullOr(LongText)),
  expires_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
  assignments: Schema.optionalKey(Schema.Array(JurorAssignment).check(Schema.isMaxLength(200))),
}).annotate({ identifier: "JurorCreate" });

export type JurorCreate = typeof JurorCreate.Type;

export const JurorUpdate = Schema.Struct({
  name: Schema.optionalKey(ShortName),
  note: Schema.optionalKey(Schema.NullOr(LongText)),
  expires_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
  assignments: Schema.optionalKey(Schema.Array(JurorAssignment).check(Schema.isMaxLength(200))),
}).annotate({ identifier: "JurorUpdate" });

export type JurorUpdate = typeof JurorUpdate.Type;

export const JurorWithToken = Schema.Struct({
  juror: Juror,
  token: Schema.String,
}).annotate({ identifier: "JurorWithToken" });

export type JurorWithToken = typeof JurorWithToken.Type;

export const JurorVoteEntry = Schema.Struct({
  ballot_id: Schema.String,
  round_id: Schema.String,
  round_name: Schema.String,
  target: RoundTarget,
  method: Schema.Literals(["pick", "rating"]),
  topic_id: Schema.NullOr(Schema.String),
  class_id: Schema.NullOr(Schema.String),
  division_id: Schema.NullOr(Schema.String),
  entry_id: Schema.String,
  submission_id: Schema.NullOr(Schema.String),
  participant_id: Schema.String,
  participant_first_name: Schema.String,
  participant_last_name: Schema.String,
  value: Schema.Int,
  favorite: Schema.Boolean,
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

export class InvalidJurorAssignment extends Schema.TaggedError<InvalidJurorAssignment>()(
  "InvalidJurorAssignment",
  {},
  { httpApiStatus: 400 },
) {}
