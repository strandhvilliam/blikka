import * as Predicate from "effect/Predicate";
import { hasCameraExif, type PhotoExif } from "./exifSchema.ts";
import {
  type AllowedFormatsRule,
  type ChronologicalOrderRule,
  EDITING_SOFTWARE_KEYWORDS,
  type EditingIndicatorsRule,
  EXIF_DEPENDENT_RULES,
  type MinResolutionRule,
  type NoDuplicatePhotosRule,
  type PhotoValidationEntry,
  type PhotoValidationInput,
  type RapidFireRule,
  type SameDeviceRule,
  TIMESTAMP_DEPENDENT_RULES,
  type ValidationFinding,
  ValidationFindingDetails,
  type ValidationOutcome,
  type ValidationRule,
  type ValidationRuleKey,
  type ValidationSeverity,
  type WithinTimeframeRule,
} from "./validationSchema.ts";

const AI_DIGITAL_SOURCE_MARKERS: ReadonlyArray<string> = [
  "trainedalgorithmicmedia",
  "compositewithtrainedalgorithmicmedia",
  "algorithmicmedia",
];

const CORPORATE_SUFFIX_RE =
  /\b(corporation|corp\.?|co\.?,?\s*ltd\.?|inc\.?|ltd\.?|company|imaging|optical|electronics)\b/gi;

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

const detailsCases = ValidationFindingDetails.cases;

type NormalizedDevice = {
  readonly key: string;
  readonly label: string;
};

type TimeWindow = {
  readonly startMs: number | null;
  readonly endMs: number | null;
};

type TimedEntry = {
  readonly entry: PhotoValidationEntry;
  readonly takenMs: number;
};

type TimedEntryPair = {
  readonly prev: TimedEntry;
  readonly curr: TimedEntry;
};

type CheckedTimeframeEntry = {
  readonly entry: PhotoValidationEntry;
  readonly takenMs: number;
  readonly startMs: number | null;
  readonly endMs: number | null;
  readonly outside: boolean;
};

export type MetadataAudit = {
  readonly findings: ReadonlyArray<ValidationFinding>;
  readonly missingExifTopics: ReadonlySet<string>;
};

const toEpochMs = (value: Date | string | null | undefined): number | null => {
  if (value === null || value === undefined) {
    return null;
  }

  const ms = Predicate.isDate(value) ? value.getTime() : Date.parse(value);

  return Number.isFinite(ms) ? ms : null;
};

const toIso = (ms: number): string => new Date(ms).toISOString();

const toNullableIso = (ms: number | null): string | null => (ms === null ? null : toIso(ms));

const photoIdsOf = (entries: ReadonlyArray<PhotoValidationEntry>): ReadonlyArray<string> => {
  const ids: Array<string> = [];

  for (const entry of entries) {
    if (entry.photo_id) {
      ids.push(entry.photo_id);
    }
  }

  return ids;
};

const makeFinding = (
  rule: ValidationRuleKey,
  severity: ValidationSeverity,
  outcome: ValidationOutcome,
  entries: ReadonlyArray<PhotoValidationEntry>,
  details: ValidationFindingDetails,
): ValidationFinding => ({
  rule,
  code: details._tag,
  severity,
  outcome,
  topic_ids: entries.map((entry) => entry.topic_id),
  photo_ids: photoIdsOf(entries),
  details,
});

const resolveTimeWindow = (
  entry: PhotoValidationEntry,
  compStartMs: number | null,
  compEndMs: number | null,
): TimeWindow | null => {
  const startMs = toEpochMs(entry.topic_opens_at) ?? compStartMs;
  const endMs = toEpochMs(entry.topic_closes_at) ?? compEndMs;

  if (startMs === null && endMs === null) {
    return null;
  }

  return { startMs, endMs };
};

const adjacentTimedPairs = (entries: ReadonlyArray<PhotoValidationEntry>): ReadonlyArray<TimedEntryPair> => {
  const pairs: Array<TimedEntryPair> = [];
  let prev: TimedEntry | null = null;

  for (const entry of entries) {
    const takenMs = toEpochMs(entry.exif?.taken_at);

    if (takenMs === null) {
      continue;
    }

    const curr: TimedEntry = { entry, takenMs };

    if (prev !== null) {
      pairs.push({ prev, curr });
    }

    prev = curr;
  }

  return pairs;
};

const normalizeContentType = (value: string | null | undefined): string | null => {
  if (!value) {
    return null;
  }

  const lower = value.toLowerCase().trim();

  if (lower === "image/jpg") {
    return "image/jpeg";
  }

  if (lower === "image/heif") {
    return "image/heic";
  }

  return lower;
};

const normalizeDevice = (exif: PhotoExif | null, matchSerial: boolean): NormalizedDevice | null => {
  if (!exif) {
    return null;
  }

  const rawMake = exif.make?.trim() ?? "";
  const rawModel = exif.model?.trim() ?? "";
  const rawCamera = exif.camera?.trim() ?? "";

  if (!rawMake && !rawModel && !rawCamera) {
    return null;
  }

  const cleanMake = rawMake.replace(CORPORATE_SUFFIX_RE, "").replace(/\s+/g, " ").trim();
  const cleanModel = rawModel.replace(/\s+/g, " ").trim();

  let baseLabel: string;

  if (cleanMake && cleanModel) {
    baseLabel = cleanModel.toLowerCase().startsWith(cleanMake.toLowerCase())
      ? cleanModel
      : `${cleanMake} ${cleanModel}`;
  } else {
    baseLabel = cleanModel || cleanMake || rawCamera.replace(/\s+/g, " ").trim();
  }

  const serial = matchSerial ? (exif.body_serial_number?.trim() ?? "") : "";
  const key = `${baseLabel.toLowerCase()}${serial ? `#${serial.toLowerCase()}` : ""}`;
  const label = serial ? `${baseLabel} (${serial})` : baseLabel;

  return { key, label };
};

const findEditorKeyword = (software: string | null | undefined): string | null => {
  if (!software) {
    return null;
  }

  const lower = software.toLowerCase();

  for (const keyword of EDITING_SOFTWARE_KEYWORDS) {
    if (lower.includes(keyword)) {
      return software;
    }
  }

  return null;
};

const isAiDigitalSource = (value: string | null | undefined): boolean => {
  if (!value) {
    return false;
  }

  const compact = value.toLowerCase().replace(/[^a-z]/g, "");

  return AI_DIGITAL_SOURCE_MARKERS.some((marker) => compact.includes(marker));
};

const detectConstantClockOffsetHours = (
  entries: ReadonlyArray<CheckedTimeframeEntry>,
  graceMs: number,
): number | null => {
  if (entries.length < 2) {
    return null;
  }

  // Only infer a constant clock shift when every entry has both start and end bounds;
  // an open-ended window would match arbitrary shifts in the unbounded direction.
  if (entries.some((entry) => entry.startMs === null || entry.endMs === null)) {
    return null;
  }

  let bestOffset: number | null = null;

  for (let offsetHours = -14; offsetHours <= 14; offsetHours++) {
    if (offsetHours === 0) {
      continue;
    }

    const shiftMs = offsetHours * MS_PER_HOUR;

    const allFit = entries.every((entry) => {
      if (entry.startMs === null || entry.endMs === null) {
        return false;
      }

      const shifted = entry.takenMs - shiftMs;

      return shifted >= entry.startMs - graceMs && shifted <= entry.endMs + graceMs;
    });

    if (allFit && (bestOffset === null || Math.abs(offsetHours) < Math.abs(bestOffset))) {
      bestOffset = offsetHours;
    }
  }

  return bestOffset;
};

export const collectMissingMetadataFindings = (
  entries: ReadonlyArray<PhotoValidationEntry>,
  enabledRules: ReadonlyArray<ValidationRule>,
  competition: PhotoValidationInput["competition"],
): MetadataAudit => {
  const enabledExifRules: Array<ValidationRuleKey> = [];
  const enabledTimestampRules: Array<ValidationRuleKey> = [];
  let checkMissingExif = false;

  for (const rule of enabledRules) {
    if (rule.rule === "missing_exif") {
      checkMissingExif = true;
    }

    if (EXIF_DEPENDENT_RULES.has(rule.rule)) {
      enabledExifRules.push(rule.rule);
    }

    if (TIMESTAMP_DEPENDENT_RULES.has(rule.rule)) {
      enabledTimestampRules.push(rule.rule);
    }
  }

  const findings: Array<ValidationFinding> = [];
  const missingExifTopics = new Set<string>();

  if (checkMissingExif) {
    for (const entry of entries) {
      if (!hasCameraExif(entry.exif)) {
        missingExifTopics.add(entry.topic_id);
        findings.push(
          makeFinding(
            "missing_exif",
            "warning",
            "not_run",
            [entry],
            detailsCases.missing_exif.make({ skipped_rules: enabledExifRules }),
          ),
        );
      }
    }
  }

  if (enabledTimestampRules.length > 0) {
    const compStartMs = toEpochMs(competition.opens_at);
    const compEndMs = toEpochMs(competition.closes_at);

    for (const entry of entries) {
      if (missingExifTopics.has(entry.topic_id) || toEpochMs(entry.exif?.taken_at) !== null) {
        continue;
      }

      const hasWindow = resolveTimeWindow(entry, compStartMs, compEndMs) !== null;

      const applicableRule = enabledTimestampRules.find((ruleKey) => ruleKey !== "within_timeframe" || hasWindow);

      if (applicableRule !== undefined) {
        findings.push(
          makeFinding(
            applicableRule,
            "warning",
            "not_run",
            [entry],
            detailsCases.missing_timestamp.make({ skipped_rules: enabledTimestampRules }),
          ),
        );
      }
    }
  }

  return { findings, missingExifTopics };
};

export const evaluateWithinTimeframe = (
  rule: typeof WithinTimeframeRule.Type,
  entries: ReadonlyArray<PhotoValidationEntry>,
  competition: PhotoValidationInput["competition"],
): ReadonlyArray<ValidationFinding> => {
  const findings: Array<ValidationFinding> = [];
  const compStartMs = toEpochMs(competition.opens_at);
  const compEndMs = toEpochMs(competition.closes_at);
  const graceMs = rule.grace_minutes * MS_PER_MINUTE;
  const checkedEntries: Array<CheckedTimeframeEntry> = [];

  for (const entry of entries) {
    const window = resolveTimeWindow(entry, compStartMs, compEndMs);
    const takenMs = toEpochMs(entry.exif?.taken_at);

    if (window === null || takenMs === null) {
      continue;
    }

    const beforeStart = window.startMs !== null && takenMs < window.startMs - graceMs;
    const afterEnd = window.endMs !== null && takenMs > window.endMs + graceMs;
    const outside = beforeStart || afterEnd;

    checkedEntries.push({ entry, takenMs, startMs: window.startMs, endMs: window.endMs, outside });

    if (outside) {
      findings.push(
        makeFinding(
          "within_timeframe",
          rule.severity,
          "failed",
          [entry],
          detailsCases.outside_timeframe.make({
            taken_at: entry.exif?.taken_at ?? toIso(takenMs),
            window_start: toNullableIso(window.startMs),
            window_end: toNullableIso(window.endMs),
          }),
        ),
      );
    }
  }

  if (checkedEntries.length >= 2 && checkedEntries.every((item) => item.outside)) {
    const offsetHours = detectConstantClockOffsetHours(checkedEntries, graceMs);

    if (offsetHours !== null) {
      findings.push(
        makeFinding(
          "within_timeframe",
          "warning",
          "failed",
          checkedEntries.map((item) => item.entry),
          detailsCases.clock_offset_suspected.make({ offset_hours: offsetHours }),
        ),
      );
    }
  }

  return findings;
};

export const evaluateChronologicalOrder = (
  rule: typeof ChronologicalOrderRule.Type,
  entries: ReadonlyArray<PhotoValidationEntry>,
): ReadonlyArray<ValidationFinding> => {
  const findings: Array<ValidationFinding> = [];

  for (const { prev, curr } of adjacentTimedPairs(entries)) {
    if (curr.takenMs < prev.takenMs) {
      findings.push(
        makeFinding(
          "chronological_order",
          rule.severity,
          "failed",
          [prev.entry, curr.entry],
          detailsCases.out_of_order.make({
            taken_at: curr.entry.exif?.taken_at ?? toIso(curr.takenMs),
            previous_taken_at: prev.entry.exif?.taken_at ?? toIso(prev.takenMs),
          }),
        ),
      );
    }
  }

  return findings;
};

export const evaluateSameDevice = (
  rule: typeof SameDeviceRule.Type,
  entries: ReadonlyArray<PhotoValidationEntry>,
  missingExifTopics: ReadonlySet<string>,
): ReadonlyArray<ValidationFinding> => {
  if (entries.length <= 1) {
    return [];
  }

  const deviceByKey = new Map<string, string>();
  const knownEntries: Array<PhotoValidationEntry> = [];
  const missingDeviceEntries: Array<PhotoValidationEntry> = [];

  for (const entry of entries) {
    const device = normalizeDevice(entry.exif, rule.match_serial);

    if (device !== null) {
      if (!deviceByKey.has(device.key)) {
        deviceByKey.set(device.key, device.label);
      }

      knownEntries.push(entry);
    } else if (!missingExifTopics.has(entry.topic_id)) {
      missingDeviceEntries.push(entry);
    }
  }

  const uniqueDevices = Array.from(deviceByKey.values());

  if (uniqueDevices.length > 1) {
    return [
      makeFinding(
        "same_device",
        rule.severity,
        "failed",
        knownEntries,
        detailsCases.multiple_devices.make({ devices: uniqueDevices }),
      ),
    ];
  }

  if (uniqueDevices.length === 1 && missingDeviceEntries.length > 0) {
    return [
      makeFinding(
        "same_device",
        rule.severity,
        "failed",
        missingDeviceEntries,
        detailsCases.device_missing_on_some.make({
          devices: uniqueDevices,
          missing_count: missingDeviceEntries.length,
        }),
      ),
    ];
  }

  if (uniqueDevices.length === 0 && missingDeviceEntries.length > 0) {
    return missingDeviceEntries.map((entry) =>
      makeFinding(
        "same_device",
        "warning",
        "not_run",
        [entry],
        detailsCases.missing_exif.make({ skipped_rules: ["same_device"] }),
      ),
    );
  }

  return [];
};

export const evaluateEditingIndicators = (
  rule: typeof EditingIndicatorsRule.Type,
  entries: ReadonlyArray<PhotoValidationEntry>,
): ReadonlyArray<ValidationFinding> => {
  const findings: Array<ValidationFinding> = [];
  const maxDelayMs = rule.max_modify_delay_minutes * MS_PER_MINUTE;

  for (const entry of entries) {
    const exif = entry.exif;

    if (exif === null) {
      continue;
    }

    const matchedSoftware = findEditorKeyword(exif.software) ?? findEditorKeyword(exif.xmp_creator_tool);

    if (matchedSoftware !== null) {
      findings.push(
        makeFinding(
          "editing_indicators",
          rule.severity,
          "failed",
          [entry],
          detailsCases.editing_software.make({ software: matchedSoftware }),
        ),
      );
    }

    if (exif.digital_source_type && isAiDigitalSource(exif.digital_source_type)) {
      findings.push(
        makeFinding(
          "editing_indicators",
          rule.severity,
          "failed",
          [entry],
          detailsCases.ai_generated_marker.make({ digital_source_type: exif.digital_source_type }),
        ),
      );
    }

    if (exif.xmp_edited === true) {
      findings.push(
        makeFinding(
          "editing_indicators",
          rule.severity,
          "failed",
          [entry],
          detailsCases.xmp_edited.make({ software: exif.xmp_creator_tool ?? exif.software }),
        ),
      );
    }

    const takenMs = toEpochMs(exif.taken_at);
    const modifiedMs = toEpochMs(exif.modified_at);

    if (takenMs !== null && modifiedMs !== null && modifiedMs - takenMs > maxDelayMs) {
      findings.push(
        makeFinding(
          "editing_indicators",
          rule.severity,
          "failed",
          [entry],
          detailsCases.modified_after_capture.make({
            taken_at: exif.taken_at ?? toIso(takenMs),
            modify_delay_minutes: Math.round((modifiedMs - takenMs) / MS_PER_MINUTE),
          }),
        ),
      );
    }

    const width = exif.width;
    const height = exif.height;
    const exifWidth = exif.exif_width ?? null;
    const exifHeight = exif.exif_height ?? null;

    if (width !== null && height !== null && exifWidth !== null && exifHeight !== null) {
      const matchesStraight = width === exifWidth && height === exifHeight;
      const matchesSwapped = width === exifHeight && height === exifWidth;

      if (!matchesStraight && !matchesSwapped) {
        findings.push(
          makeFinding(
            "editing_indicators",
            rule.severity,
            "failed",
            [entry],
            detailsCases.dimension_mismatch.make({
              width,
              height,
              exif_width: exifWidth,
              exif_height: exifHeight,
            }),
          ),
        );
      }
    }
  }

  return findings;
};

export const evaluateNoDuplicatePhotos = (
  rule: typeof NoDuplicatePhotosRule.Type,
  entries: ReadonlyArray<PhotoValidationEntry>,
): ReadonlyArray<ValidationFinding> => {
  const groups = new Map<string, Array<PhotoValidationEntry>>();

  for (const entry of entries) {
    let key: string | null = null;

    if (entry.header_hash && entry.byte_size !== null && entry.byte_size !== undefined) {
      key = `hdr:${entry.byte_size}:${entry.header_hash}`;
    } else if (entry.etag) {
      key = `etag:${entry.etag}`;
    }

    if (key === null) {
      continue;
    }

    const bucket = groups.get(key);

    if (bucket !== undefined) {
      bucket.push(entry);
    } else {
      groups.set(key, [entry]);
    }
  }

  const findings: Array<ValidationFinding> = [];

  for (const group of groups.values()) {
    if (group.length > 1) {
      findings.push(
        makeFinding("no_duplicate_photos", rule.severity, "failed", group, detailsCases.duplicate_photo.make({})),
      );
    }
  }

  return findings;
};

export const evaluateMinResolution = (
  rule: typeof MinResolutionRule.Type,
  entries: ReadonlyArray<PhotoValidationEntry>,
): ReadonlyArray<ValidationFinding> => {
  const findings: Array<ValidationFinding> = [];

  for (const entry of entries) {
    const width = entry.exif?.width ?? null;
    const height = entry.exif?.height ?? null;

    if (width === null || height === null) {
      continue;
    }

    if (Math.max(width, height) < rule.min_long_edge_px) {
      findings.push(
        makeFinding(
          "min_resolution",
          rule.severity,
          "failed",
          [entry],
          detailsCases.resolution_too_low.make({
            width,
            height,
            min_long_edge_px: rule.min_long_edge_px,
          }),
        ),
      );
    }
  }

  return findings;
};

export const evaluateAllowedFormats = (
  rule: typeof AllowedFormatsRule.Type,
  entries: ReadonlyArray<PhotoValidationEntry>,
): ReadonlyArray<ValidationFinding> => {
  const findings: Array<ValidationFinding> = [];
  const allowed = new Set<string>(rule.formats);

  for (const entry of entries) {
    const actual = normalizeContentType(entry.content_type);

    if (actual === null || allowed.has(actual)) {
      continue;
    }

    findings.push(
      makeFinding(
        "allowed_formats",
        rule.severity,
        "failed",
        [entry],
        detailsCases.format_not_allowed.make({
          actual_format: actual,
          allowed_formats: rule.formats,
        }),
      ),
    );
  }

  return findings;
};

export const evaluateRapidFire = (
  rule: typeof RapidFireRule.Type,
  entries: ReadonlyArray<PhotoValidationEntry>,
): ReadonlyArray<ValidationFinding> => {
  const findings: Array<ValidationFinding> = [];
  const minGapMs = rule.min_gap_seconds * MS_PER_SECOND;

  for (const { prev, curr } of adjacentTimedPairs(entries)) {
    const deltaMs = curr.takenMs - prev.takenMs;

    if (deltaMs >= 0 && deltaMs < minGapMs) {
      findings.push(
        makeFinding(
          "rapid_fire",
          rule.severity,
          "failed",
          [prev.entry, curr.entry],
          detailsCases.rapid_fire.make({
            gap_seconds: Math.round(deltaMs / MS_PER_SECOND),
            min_gap_seconds: rule.min_gap_seconds,
          }),
        ),
      );
    }
  }

  return findings;
};
