import * as Schema from "effect/Schema";
import { AllowedContentType, DetectedImageType, hasCameraExif, MAX_PHOTO_BYTES, PhotoExif } from "./exifSchema.ts";

export { AllowedContentType, DetectedImageType, hasCameraExif, MAX_PHOTO_BYTES, PhotoExif };

export const ValidationSeverity = Schema.Literals(["warning", "error"]);

export type ValidationSeverity = typeof ValidationSeverity.Type;

export const ValidationRuleKey = Schema.Literals([
  "within_timeframe",
  "chronological_order",
  "same_device",
  "editing_indicators",
  "no_duplicate_photos",
  "missing_exif",
  "min_resolution",
  "allowed_formats",
  "rapid_fire",
]);

export type ValidationRuleKey = typeof ValidationRuleKey.Type;

export const ValidationOutcome = Schema.Literals(["failed", "not_run"]);

export type ValidationOutcome = typeof ValidationOutcome.Type;

export const ValidationStatus = Schema.Literals(["none", "passed", "unverified", "flagged"]);

export type ValidationStatus = typeof ValidationStatus.Type;

export const WithinTimeframeRule = Schema.Struct({
  rule: Schema.Literal("within_timeframe"),
  enabled: Schema.Boolean,
  severity: ValidationSeverity,
  grace_minutes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(180)),
});

export const ChronologicalOrderRule = Schema.Struct({
  rule: Schema.Literal("chronological_order"),
  enabled: Schema.Boolean,
  severity: ValidationSeverity,
});

export const SameDeviceRule = Schema.Struct({
  rule: Schema.Literal("same_device"),
  enabled: Schema.Boolean,
  severity: ValidationSeverity,
  match_serial: Schema.Boolean,
});

export const EditingIndicatorsRule = Schema.Struct({
  rule: Schema.Literal("editing_indicators"),
  enabled: Schema.Boolean,
  severity: ValidationSeverity,
  max_modify_delay_minutes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(1440)),
});

export const NoDuplicatePhotosRule = Schema.Struct({
  rule: Schema.Literal("no_duplicate_photos"),
  enabled: Schema.Boolean,
  severity: ValidationSeverity,
});

export const MissingExifRule = Schema.Struct({
  rule: Schema.Literal("missing_exif"),
  enabled: Schema.Boolean,
  severity: Schema.Literal("warning"),
});

export const MinResolutionRule = Schema.Struct({
  rule: Schema.Literal("min_resolution"),
  enabled: Schema.Boolean,
  severity: ValidationSeverity,
  min_long_edge_px: Schema.Int.check(Schema.isGreaterThanOrEqualTo(100), Schema.isLessThanOrEqualTo(20_000)),
});

export const AllowedFormatsRule = Schema.Struct({
  rule: Schema.Literal("allowed_formats"),
  enabled: Schema.Boolean,
  severity: ValidationSeverity,
  formats: Schema.Array(DetectedImageType).check(Schema.isMinLength(1)),
});

export const RapidFireRule = Schema.Struct({
  rule: Schema.Literal("rapid_fire"),
  enabled: Schema.Boolean,
  severity: ValidationSeverity,
  min_gap_seconds: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(3600)),
});

export const ValidationRule = Schema.Union([
  WithinTimeframeRule,
  ChronologicalOrderRule,
  SameDeviceRule,
  EditingIndicatorsRule,
  NoDuplicatePhotosRule,
  MissingExifRule,
  MinResolutionRule,
  AllowedFormatsRule,
  RapidFireRule,
])
  .annotate({ identifier: "ValidationRule" })
  .pipe(Schema.toTaggedUnion("rule"));

export type ValidationRule = typeof ValidationRule.Type;

export const ValidationRules = Schema.Array(ValidationRule);

export type ValidationRules = typeof ValidationRules.Type;

export const ValidationFindingCode = Schema.Literals([
  "outside_timeframe",
  "clock_offset_suspected",
  "out_of_order",
  "multiple_devices",
  "device_missing_on_some",
  "editing_software",
  "xmp_edited",
  "ai_generated_marker",
  "modified_after_capture",
  "dimension_mismatch",
  "duplicate_photo",
  "missing_exif",
  "missing_timestamp",
  "resolution_too_low",
  "format_not_allowed",
  "rapid_fire",
]);

export type ValidationFindingCode = typeof ValidationFindingCode.Type;

export const ValidationFindingDetails = Schema.TaggedUnion({
  outside_timeframe: {
    taken_at: Schema.String,
    window_start: Schema.NullOr(Schema.String),
    window_end: Schema.NullOr(Schema.String),
  },
  clock_offset_suspected: {
    offset_hours: Schema.Int,
  },
  out_of_order: {
    taken_at: Schema.String,
    previous_taken_at: Schema.String,
  },
  multiple_devices: {
    devices: Schema.Array(Schema.String),
  },
  device_missing_on_some: {
    devices: Schema.Array(Schema.String),
    missing_count: Schema.Int,
  },
  editing_software: {
    software: Schema.String,
  },
  xmp_edited: {
    software: Schema.NullOr(Schema.String),
  },
  ai_generated_marker: {
    digital_source_type: Schema.String,
  },
  modified_after_capture: {
    taken_at: Schema.String,
    modify_delay_minutes: Schema.Int,
  },
  dimension_mismatch: {
    width: Schema.Int,
    height: Schema.Int,
    exif_width: Schema.Int,
    exif_height: Schema.Int,
  },
  duplicate_photo: {},
  missing_exif: {
    skipped_rules: Schema.Array(ValidationRuleKey),
  },
  missing_timestamp: {
    skipped_rules: Schema.Array(ValidationRuleKey),
  },
  resolution_too_low: {
    width: Schema.Int,
    height: Schema.Int,
    min_long_edge_px: Schema.Int,
  },
  format_not_allowed: {
    actual_format: Schema.String,
    allowed_formats: Schema.Array(DetectedImageType),
  },
  rapid_fire: {
    gap_seconds: Schema.Int,
    min_gap_seconds: Schema.Int,
  },
}).annotate({ identifier: "ValidationFindingDetails" });

export type ValidationFindingDetails = typeof ValidationFindingDetails.Type;

export const ValidationFinding = Schema.Struct({
  rule: ValidationRuleKey,
  code: ValidationFindingCode,
  severity: ValidationSeverity,
  outcome: ValidationOutcome,
  topic_ids: Schema.Array(Schema.String),
  photo_ids: Schema.Array(Schema.String),
  details: ValidationFindingDetails,
}).annotate({ identifier: "ValidationFinding" });

export type ValidationFinding = typeof ValidationFinding.Type;

export const ValidationSummary = Schema.Struct({
  status: ValidationStatus,
  findings: Schema.Array(ValidationFinding),
  failed_count: Schema.Int,
  blocking_count: Schema.Int,
  warning_count: Schema.Int,
  unverified_count: Schema.Int,
}).annotate({ identifier: "ValidationSummary" });

export type ValidationSummary = typeof ValidationSummary.Type;

export type PhotoValidationEntry = {
  readonly topic_id: string;
  readonly position: number;
  readonly photo_id?: string | null | undefined;
  readonly topic_opens_at?: Date | string | null | undefined;
  readonly topic_closes_at?: Date | string | null | undefined;
  readonly content_type?: string | null | undefined;
  readonly byte_size?: number | null | undefined;
  readonly etag?: string | null | undefined;
  readonly header_hash?: string | null | undefined;
  readonly exif: PhotoExif | null;
};

export type PhotoValidationInput = {
  readonly rules: ReadonlyArray<ValidationRule>;
  readonly competition: {
    readonly opens_at: Date | string | null;
    readonly closes_at: Date | string | null;
  };
  readonly entries: ReadonlyArray<PhotoValidationEntry>;
};

export type SummarizableFinding = {
  readonly outcome: ValidationOutcome;
  readonly severity: ValidationSeverity;
  readonly topic_ids: ReadonlyArray<string>;
  readonly overruled_at?: Date | string | null | undefined;
};

export type ValidationCounts = {
  readonly status: ValidationStatus;
  readonly failed_count: number;
  readonly blocking_count: number;
  readonly warning_count: number;
  readonly unverified_count: number;
};

export const RECOMMENDED_VALIDATION_RULES: ReadonlyArray<ValidationRule> = [
  { rule: "within_timeframe", enabled: true, severity: "warning", grace_minutes: 10 },
  { rule: "chronological_order", enabled: true, severity: "warning" },
  { rule: "same_device", enabled: true, severity: "warning", match_serial: false },
  { rule: "editing_indicators", enabled: true, severity: "warning", max_modify_delay_minutes: 60 },
  { rule: "no_duplicate_photos", enabled: true, severity: "warning" },
  { rule: "missing_exif", enabled: true, severity: "warning" },
  { rule: "min_resolution", enabled: false, severity: "warning", min_long_edge_px: 1200 },
  { rule: "allowed_formats", enabled: false, severity: "error", formats: ["image/jpeg", "image/heic"] },
  { rule: "rapid_fire", enabled: false, severity: "warning", min_gap_seconds: 5 },
];

export const DEFAULT_DISABLED_VALIDATION_RULES: ReadonlyArray<ValidationRule> = RECOMMENDED_VALIDATION_RULES.map(
  (rule) => ({ ...rule, enabled: false }),
);

export const mergeWithDefaultRules = (configured: ReadonlyArray<ValidationRule>): ReadonlyArray<ValidationRule> => {
  const byKey = new Map<ValidationRuleKey, ValidationRule>(configured.map((rule) => [rule.rule, rule]));

  return DEFAULT_DISABLED_VALIDATION_RULES.map((fallback) => byKey.get(fallback.rule) ?? fallback);
};

export const EXIF_DEPENDENT_RULES: ReadonlySet<ValidationRuleKey> = new Set([
  "within_timeframe",
  "chronological_order",
  "same_device",
  "editing_indicators",
  "rapid_fire",
]);

export const TIMESTAMP_DEPENDENT_RULES: ReadonlySet<ValidationRuleKey> = new Set([
  "within_timeframe",
  "chronological_order",
  "rapid_fire",
]);

export const EDITING_SOFTWARE_KEYWORDS: ReadonlyArray<string> = [
  "photoshop",
  "lightroom",
  "gimp",
  "affinity",
  "capture one",
  "luminar",
  "pixlr",
  "snapseed",
  "acdsee",
  "paintshop",
  "darktable",
  "rawtherapee",
  "dxo",
  "on1",
  "photomator",
  "pixelmator",
  "vsco",
  "canva",
  "fotor",
  "polarr",
  "meitu",
  "procreate",
  "adobe",
  "skylum",
  "topaz",
  "midjourney",
  "dall-e",
  "stable diffusion",
  "firefly",
];
