import { ContactSheetConfig } from "@blikka/photos/contactSheet";
import { ValidationFindingCode, ValidationRuleKey, ValidationRules } from "@blikka/photos/validate";
import * as Schema from "effect/Schema";
import { LongText, ShortName, slugify, Timestamps, UUID } from "../kit/schemas.ts";

export const Competition = Schema.Struct({
  id: Schema.String,
  organization_id: Schema.String,
  slug: Schema.String,
  name: Schema.String,
  description: Schema.String,
  time_zone: Schema.String,
  published_at: Schema.NullOr(Schema.Date),
  opens_at: Schema.NullOr(Schema.Date),
  closes_at: Schema.NullOr(Schema.Date),
  topics_in_sequence: Schema.Boolean,
  minutes_per_topic: Schema.NullOr(Schema.Int),
  reference_prefix: Schema.NullOr(Schema.String),
  reference_digits: Schema.NullOr(Schema.Int),
  reference_mode: Schema.Literals(["assigned", "typed"]),
  validation_rules: ValidationRules,
  contact_sheet_config: Schema.NullOr(ContactSheetConfig),
  ...Timestamps,
}).annotate({ identifier: "Competition" });

export type Competition = typeof Competition.Type;

export const CompetitionName = ShortName;

export const CompetitionDescription = LongText;

export const TimeZone = Schema.String.check(
  Schema.makeFilter((timeZone: string) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone });

      return true;
    } catch {
      return "not an IANA time zone";
    }
  }),
);

export const MinutesPerTopic = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(1440));

// Shown before participant numbers with a dash: SW makes 142 read SW-142.
export const ReferencePrefix = Schema.String.check(Schema.isPattern(/^[A-Z]{1,5}$/));

// Participant numbers are left-padded with zeros to at least this many digits: 4 makes 42 read 0042.
export const ReferenceDigits = Schema.Literals([3, 4, 5]);

// assigned: Blikka gives each participant the next number. typed: participants type the number they were given.
export const ReferenceMode = Schema.Literals(["assigned", "typed"]);

export const CompetitionCreate = Schema.Struct({
  organization_id: UUID,
  name: CompetitionName,
  time_zone: TimeZone,
}).annotate({ identifier: "CompetitionCreate" });

export type CompetitionCreate = typeof CompetitionCreate.Type;

export const CompetitionUpdate = Schema.Struct({
  name: Schema.optionalKey(CompetitionName),
  description: Schema.optionalKey(CompetitionDescription),
  time_zone: Schema.optionalKey(TimeZone),
  opens_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
  closes_at: Schema.optionalKey(Schema.NullOr(Schema.Date)),
  topics_in_sequence: Schema.optionalKey(Schema.Boolean),
  minutes_per_topic: Schema.optionalKey(Schema.NullOr(MinutesPerTopic)),
  reference_prefix: Schema.optionalKey(Schema.NullOr(ReferencePrefix)),
  reference_digits: Schema.optionalKey(Schema.NullOr(ReferenceDigits)),
  reference_mode: Schema.optionalKey(ReferenceMode),
  validation_rules: Schema.optionalKey(ValidationRules),
  contact_sheet_config: Schema.optionalKey(Schema.NullOr(ContactSheetConfig)),
}).annotate({ identifier: "CompetitionUpdate" });

export type CompetitionUpdate = typeof CompetitionUpdate.Type;

export class CompetitionHasNoTopics extends Schema.TaggedError<CompetitionHasNoTopics>()(
  "CompetitionHasNoTopics",
  {},
  { httpApiStatus: 409 },
) {}

export class CompetitionHasParticipants extends Schema.TaggedError<CompetitionHasParticipants>()(
  "CompetitionHasParticipants",
  {},
  { httpApiStatus: 409 },
) {}

export class CompetitionWindowInvalid extends Schema.TaggedError<CompetitionWindowInvalid>()(
  "CompetitionWindowInvalid",
  {},
  { httpApiStatus: 400 },
) {}

export class CompetitionOpen extends Schema.TaggedError<CompetitionOpen>()(
  "CompetitionOpen",
  {},
  { httpApiStatus: 409 },
) {}

export class TimeLimitNeedsSequence extends Schema.TaggedError<TimeLimitNeedsSequence>()(
  "TimeLimitNeedsSequence",
  {},
  { httpApiStatus: 400 },
) {}

const RESERVED_COMPETITION_SLUGS: ReadonlySet<string> = new Set(["new"]);

export const slugOf = (name: string): string => {
  const base = slugify(name, "event");

  return RESERVED_COMPETITION_SLUGS.has(base) ? `${base}-event` : base;
};

export class CompetitionNameTaken extends Schema.TaggedError<CompetitionNameTaken>()(
  "CompetitionNameTaken",
  {},
  { httpApiStatus: 409 },
) {}

export class CompetitionNotFound extends Schema.TaggedError<CompetitionNotFound>()(
  "CompetitionNotFound",
  {},
  { httpApiStatus: 404 },
) {}

export const OverviewPaceBucket = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  uploads: Schema.Int,
  cumulative: Schema.NullOr(Schema.Int),
  errors: Schema.Int,
  state: Schema.Literals(["past", "current", "future"]),
}).annotate({ identifier: "OverviewPaceBucket" });

export type OverviewPaceBucket = typeof OverviewPaceBucket.Type;

export const OverviewClassProgress = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  participants: Schema.Int,
  finished: Schema.Int,
  flag_count: Schema.Int,
}).annotate({ identifier: "OverviewClassProgress" });

export type OverviewClassProgress = typeof OverviewClassProgress.Type;

export const OverviewValidationIssue = Schema.Struct({
  id: Schema.String,
  participant_id: Schema.String,
  reference: Schema.Int,
  first_name: Schema.String,
  last_name: Schema.String,
  rule: ValidationRuleKey,
  code: ValidationFindingCode,
  severity: Schema.Literals(["critical", "warning"]),
  created_at: Schema.Date,
}).annotate({ identifier: "OverviewValidationIssue" });

export type OverviewValidationIssue = typeof OverviewValidationIssue.Type;

export const OverviewPendingVoter = Schema.Struct({
  id: Schema.String,
  reference: Schema.Int,
  first_name: Schema.String,
  last_name: Schema.String,
}).annotate({ identifier: "OverviewPendingVoter" });

export type OverviewPendingVoter = typeof OverviewPendingVoter.Type;

export const OverviewPeerVoting = Schema.Struct({
  round_id: Schema.String,
  eligible: Schema.Int,
  voted: Schema.Int,
  tied_at_top: Schema.Boolean,
  top_score: Schema.Int,
  pending_voters: Schema.Array(OverviewPendingVoter),
}).annotate({ identifier: "OverviewPeerVoting" });

export type OverviewPeerVoting = typeof OverviewPeerVoting.Type;

export const CompetitionOverview = Schema.Struct({
  upload_rate_per_min: Schema.Finite,
  pace: Schema.Array(OverviewPaceBucket),
  classes: Schema.Array(OverviewClassProgress),
  open_findings_count: Schema.Int,
  validation_issues: Schema.Array(OverviewValidationIssue),
  peer_voting: Schema.NullOr(OverviewPeerVoting),
}).annotate({ identifier: "CompetitionOverview" });

export type CompetitionOverview = typeof CompetitionOverview.Type;
