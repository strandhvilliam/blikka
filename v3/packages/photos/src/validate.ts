import {
  collectMissingMetadataFindings,
  evaluateAllowedFormats,
  evaluateChronologicalOrder,
  evaluateEditingIndicators,
  evaluateMinResolution,
  evaluateNoDuplicatePhotos,
  evaluateRapidFire,
  evaluateSameDevice,
  evaluateWithinTimeframe,
} from "./rules.ts";
import {
  type PhotoValidationInput,
  type SummarizableFinding,
  type ValidationCounts,
  type ValidationFinding,
  type ValidationFindingCode,
  ValidationRule,
  type ValidationRuleKey,
  type ValidationStatus,
  type ValidationSummary,
} from "./validationSchema.ts";

export {
  AllowedContentType,
  AllowedFormatsRule,
  ChronologicalOrderRule,
  DEFAULT_DISABLED_VALIDATION_RULES,
  DetectedImageType,
  EDITING_SOFTWARE_KEYWORDS,
  EditingIndicatorsRule,
  EXIF_DEPENDENT_RULES,
  hasCameraExif,
  MAX_PHOTO_BYTES,
  mergeWithDefaultRules,
  MinResolutionRule,
  MissingExifRule,
  NoDuplicatePhotosRule,
  PhotoExif,
  type PhotoValidationEntry,
  type PhotoValidationInput,
  RapidFireRule,
  RECOMMENDED_VALIDATION_RULES,
  SameDeviceRule,
  type SummarizableFinding,
  type ValidationCounts,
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
  WithinTimeframeRule,
} from "./validationSchema.ts";

export const summarizeFindings = (
  findings: ReadonlyArray<SummarizableFinding>,
  hasEnabledRules: boolean,
  hasEntries: boolean,
): ValidationCounts => {
  if (!hasEnabledRules || !hasEntries) {
    return {
      status: "none",
      failed_count: 0,
      blocking_count: 0,
      warning_count: 0,
      unverified_count: 0,
    };
  }

  let failedCount = 0;
  let blockingCount = 0;
  let warningCount = 0;
  const unverifiedTopics = new Set<string>();
  let unverifiedWithoutTopic = 0;

  for (const finding of findings) {
    if (finding.overruled_at !== null && finding.overruled_at !== undefined) {
      continue;
    }

    if (finding.outcome === "failed") {
      failedCount += 1;

      if (finding.severity === "error") {
        blockingCount += 1;
      } else {
        warningCount += 1;
      }
    } else if (finding.topic_ids.length > 0) {
      for (const topicId of finding.topic_ids) {
        unverifiedTopics.add(topicId);
      }
    } else {
      unverifiedWithoutTopic += 1;
    }
  }

  const unverifiedCount = unverifiedTopics.size + unverifiedWithoutTopic;
  const status: ValidationStatus = failedCount > 0 ? "flagged" : unverifiedCount > 0 ? "unverified" : "passed";

  return {
    status,
    failed_count: failedCount,
    blocking_count: blockingCount,
    warning_count: warningCount,
    unverified_count: unverifiedCount,
  };
};

export const findingSignature = (finding: {
  readonly rule: ValidationRuleKey;
  readonly code: ValidationFindingCode;
  readonly topic_ids: ReadonlyArray<string>;
  readonly photo_ids: ReadonlyArray<string>;
}): string => {
  const photos = [...finding.photo_ids].sort().join(",");
  const topics = [...finding.topic_ids].sort().join(",");

  return `${finding.rule}|${finding.code}|${photos || topics}`;
};

export const validatePhotoSet = (input: PhotoValidationInput): ValidationSummary => {
  const enabledRules = input.rules.filter((rule) => rule.enabled);

  if (enabledRules.length === 0 || input.entries.length === 0) {
    return {
      status: "none",
      findings: [],
      failed_count: 0,
      blocking_count: 0,
      warning_count: 0,
      unverified_count: 0,
    };
  }

  const entries = [...input.entries].sort((a, b) => a.position - b.position);
  const metadata = collectMissingMetadataFindings(entries, enabledRules, input.competition);
  const findings: Array<ValidationFinding> = [...metadata.findings];

  for (const rule of enabledRules) {
    const ruleFindings = ValidationRule.match(rule, {
      missing_exif: () => [],
      within_timeframe: (r) => evaluateWithinTimeframe(r, entries, input.competition),
      chronological_order: (r) => evaluateChronologicalOrder(r, entries),
      same_device: (r) => evaluateSameDevice(r, entries, metadata.missingExifTopics),
      editing_indicators: (r) => evaluateEditingIndicators(r, entries),
      no_duplicate_photos: (r) => evaluateNoDuplicatePhotos(r, entries),
      min_resolution: (r) => evaluateMinResolution(r, entries),
      allowed_formats: (r) => evaluateAllowedFormats(r, entries),
      rapid_fire: (r) => evaluateRapidFire(r, entries),
    });

    findings.push(...ruleFindings);
  }

  const summary = summarizeFindings(findings, true, true);

  return {
    ...summary,
    findings,
  };
};
