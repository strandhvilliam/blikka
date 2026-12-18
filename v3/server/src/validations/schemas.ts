import {
  ValidationFinding,
  ValidationFindingCode,
  ValidationFindingDetails,
  ValidationOutcome,
  ValidationRule,
  ValidationRuleKey,
  ValidationRules,
  ValidationSeverity,
  ValidationStatus,
  ValidationSummary,
} from "@blikka/photos/validate";
import * as Schema from "effect/Schema";
import { Timestamps } from "../kit/schemas.ts";

export {
  ValidationFinding,
  ValidationFindingCode,
  ValidationFindingDetails,
  ValidationOutcome,
  ValidationRule,
  ValidationRuleKey,
  ValidationRules,
  ValidationSeverity,
  ValidationStatus,
  ValidationSummary,
};

export const PersistedValidationFinding = Schema.Struct({
  id: Schema.String,
  participant_id: Schema.String,
  rule: ValidationRuleKey,
  code: ValidationFindingCode,
  severity: ValidationSeverity,
  outcome: ValidationOutcome,
  topic_ids: Schema.Array(Schema.String),
  photo_ids: Schema.Array(Schema.String),
  details: ValidationFindingDetails,
  overruled_at: Schema.NullOr(Schema.Date),
  overruled_by: Schema.NullOr(Schema.String),
  ...Timestamps,
}).annotate({ identifier: "PersistedValidationFinding" });

export type PersistedValidationFinding = typeof PersistedValidationFinding.Type;

export const ParticipantValidation = Schema.Struct({
  participant_id: Schema.String,
  status: ValidationStatus,
  failed_count: Schema.Int,
  blocking_count: Schema.Int,
  warning_count: Schema.Int,
  unverified_count: Schema.Int,
  findings: Schema.Array(PersistedValidationFinding),
}).annotate({ identifier: "ParticipantValidation" });

export type ParticipantValidation = typeof ParticipantValidation.Type;

export const OverruleValidationPayload = Schema.Struct({
  overruled: Schema.Boolean,
}).annotate({ identifier: "OverruleValidationPayload" });

export type OverruleValidationPayload = typeof OverruleValidationPayload.Type;

export const RevalidateCompetitionResponse = Schema.Struct({
  revalidated: Schema.Int,
}).annotate({ identifier: "RevalidateCompetitionResponse" });

export type RevalidateCompetitionResponse = typeof RevalidateCompetitionResponse.Type;

export class ValidationFindingNotFound extends Schema.TaggedError<ValidationFindingNotFound>()(
  "ValidationFindingNotFound",
  {},
  { httpApiStatus: 404 },
) {}
