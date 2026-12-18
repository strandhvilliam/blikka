import {
  type PhotoExif,
  type PhotoValidationEntry,
  validatePhotoSet,
  type ValidationFinding,
  type ValidationFindingCode,
  ValidationFindingDetails,
  type ValidationOutcome,
  type ValidationRule,
  type ValidationRuleKey,
  type ValidationSeverity,
  type ValidationSummary,
} from "@blikka/photos/validate";
import { m } from "@/paraglide/messages.js";
import { resolveContentType } from "./exif.ts";
import { clock } from "./timeZone.ts";

export type FindingLike = {
  readonly rule: ValidationRuleKey;
  readonly code: ValidationFindingCode;
  readonly severity: ValidationSeverity;
  readonly outcome: ValidationOutcome;
  readonly topic_ids: ReadonlyArray<string>;
  readonly details: ValidationFindingDetails;
};

export type FindingTone = "error" | "warning";

export const findingTone = (finding: Pick<FindingLike, "outcome" | "severity">): FindingTone =>
  finding.outcome === "failed" && finding.severity === "error" ? "error" : "warning";

export const isRollWideFinding = (finding: Pick<FindingLike, "code" | "topic_ids">): boolean =>
  finding.code === "clock_offset_suspected" ||
  finding.code === "multiple_devices" ||
  finding.code === "device_missing_on_some" ||
  finding.topic_ids.length > 1;

export const VALIDATION_RULE_LABELS: Record<ValidationRuleKey, string> = {
  within_timeframe: "Capture time window",
  chronological_order: "Chronological order",
  same_device: "Same camera",
  editing_indicators: "Editing indicators",
  no_duplicate_photos: "No duplicate photos",
  missing_exif: "Missing EXIF notice",
  min_resolution: "Minimum resolution",
  allowed_formats: "Allowed file formats",
  rapid_fire: "Minimum gap between topics",
};

export const VALIDATION_RULE_DESCRIPTIONS: Record<ValidationRuleKey, string> = {
  within_timeframe: "Check that each photo's EXIF capture time falls inside its topic or event window.",
  chronological_order: "Check that photos follow topic order by capture time.",
  same_device: "Check that all photos in a participant's entry were taken with the same camera.",
  editing_indicators: "Flag photo editing software, XMP edit markers, delayed modifications, or cropped dimensions.",
  no_duplicate_photos: "Flag the same photo submitted for more than one topic.",
  missing_exif: "Warn participants when EXIF camera data is missing and mark EXIF checks as not run for organizers.",
  min_resolution: "Check that the photo's longest edge meets a minimum pixel size.",
  allowed_formats: "Restrict uploads to selected image formats based on file header bytes.",
  rapid_fire: "Warn when adjacent topics were shot within a few seconds of each other.",
};

export const formatParticipantFinding = (finding: FindingLike): string =>
  ValidationFindingDetails.match(finding.details, {
    outside_timeframe: () => m.live_val_outside_timeframe(),
    clock_offset_suspected: ({ offset_hours }) =>
      m.live_val_clock_offset({ hours: offset_hours > 0 ? `+${offset_hours}` : String(offset_hours) }),
    out_of_order: () => m.live_val_out_of_order(),
    multiple_devices: ({ devices }) => m.live_val_multiple_devices({ devices: devices.join(", ") }),
    device_missing_on_some: () => m.live_val_device_missing_on_some(),
    editing_software: ({ software }) => m.live_val_editing_software({ software }),
    xmp_edited: () => m.live_val_xmp_edited(),
    ai_generated_marker: () => m.live_val_ai_generated(),
    modified_after_capture: () => m.live_val_modified_after_capture(),
    dimension_mismatch: () => m.live_val_dimension_mismatch(),
    duplicate_photo: () => m.live_val_duplicate_photo(),
    missing_exif: () => m.live_val_missing_exif(),
    missing_timestamp: () => m.live_val_missing_timestamp(),
    resolution_too_low: ({ min_long_edge_px }) => m.live_val_resolution_too_low({ min: String(min_long_edge_px) }),
    format_not_allowed: () => m.live_val_format_not_allowed(),
    rapid_fire: () => m.live_val_rapid_fire(),
  });

export const formatOrganizerFinding = (finding: FindingLike, timeZone: string): string =>
  ValidationFindingDetails.match(finding.details, {
    outside_timeframe: ({ taken_at }) => `Taken at ${clock(new Date(taken_at), timeZone)}, outside allowed window`,
    clock_offset_suspected: ({ offset_hours }) =>
      `Camera clock appears off by ${offset_hours > 0 ? `+${offset_hours}` : String(offset_hours)} h across the roll`,
    out_of_order: () => "Captured earlier than the previous topic",
    multiple_devices: ({ devices }) => `Multiple cameras: ${devices.join(", ")}`,
    device_missing_on_some: ({ devices, missing_count }) =>
      `Camera missing on ${missing_count} photo(s); others used ${devices.join(", ")}`,
    editing_software: ({ software }) => `Editing software detected (${software})`,
    xmp_edited: ({ software }) => (software ? `XMP edit history (${software})` : "XMP edit history detected"),
    ai_generated_marker: () => "Marked as AI-generated in IPTC/XMP metadata",
    modified_after_capture: ({ modify_delay_minutes }) => `Modified ${modify_delay_minutes} min after capture`,
    dimension_mismatch: ({ width, height, exif_width, exif_height }) =>
      `Dimensions (${width}×${height}) differ from EXIF (${exif_width}×${exif_height})`,
    duplicate_photo: () => "Duplicate photo used across multiple topics",
    missing_exif: ({ skipped_rules }) => {
      const skipped = skipped_rules.map((key) => VALIDATION_RULE_LABELS[key]).join(", ");

      return skipped ? `No EXIF data (checks not run: ${skipped})` : "No EXIF camera data";
    },
    missing_timestamp: () => "No capture timestamp in EXIF (time checks not run)",
    resolution_too_low: ({ width, height, min_long_edge_px }) =>
      `Low resolution (${width}×${height}, min ${min_long_edge_px} px)`,
    format_not_allowed: ({ actual_format }) => `Format ${actual_format} not allowed`,
    rapid_fire: ({ gap_seconds, min_gap_seconds }) =>
      `Taken ${gap_seconds} s after previous topic (min ${min_gap_seconds} s)`,
  });

export type LiveTopicLike = {
  readonly id: string;
  readonly position: number;
  readonly opens_at: string | null;
  readonly closes_at: string | null;
  readonly photo?:
    | {
        readonly id: string;
        readonly content_type: string;
        readonly byte_size: number;
        readonly etag: string;
        readonly header_hash: string | null;
        readonly exif: PhotoExif | null;
      }
    | null
    | undefined;
};

export type PickedPhotoLike = {
  readonly file: Pick<File, "name" | "size" | "type">;
  readonly exif: PhotoExif | null;
  readonly detectedType: string | null;
  readonly headerHash: string | null;
};

export type LiveValidationCompetition = {
  readonly opens_at: string | null;
  readonly closes_at: string | null;
  readonly validation_rules: ReadonlyArray<ValidationRule>;
};

export const validateLivePhotos = (
  competition: LiveValidationCompetition,
  topics: ReadonlyArray<LiveTopicLike>,
  pickedByTopic: Readonly<Record<string, PickedPhotoLike>>,
): ValidationSummary => {
  const entries: Array<PhotoValidationEntry> = [];

  for (const topic of topics) {
    const local = pickedByTopic[topic.id];

    if (local !== undefined) {
      entries.push({
        topic_id: topic.id,
        position: topic.position,
        photo_id: null,
        topic_opens_at: topic.opens_at,
        topic_closes_at: topic.closes_at,
        content_type: local.detectedType ?? resolveContentType(local.file),
        byte_size: local.file.size,
        etag: null,
        header_hash: local.headerHash,
        exif: local.exif,
      });

      continue;
    }

    const remote = topic.photo ?? null;

    if (remote !== null) {
      entries.push({
        topic_id: topic.id,
        position: topic.position,
        photo_id: remote.id,
        topic_opens_at: topic.opens_at,
        topic_closes_at: topic.closes_at,
        content_type: remote.content_type,
        byte_size: remote.byte_size,
        etag: remote.etag,
        header_hash: remote.header_hash,
        exif: remote.exif,
      });
    }
  }

  return validatePhotoSet({
    rules: competition.validation_rules,
    competition: {
      opens_at: competition.opens_at,
      closes_at: competition.closes_at,
    },
    entries,
  });
};

export type GroupedFindings = {
  readonly byTopic: ReadonlyMap<string, ReadonlyArray<ValidationFinding>>;
  readonly rollWide: ReadonlyArray<ValidationFinding>;
};

export const groupFindingsByTopic = (findings: ReadonlyArray<ValidationFinding>): GroupedFindings => {
  const byTopic = new Map<string, Array<ValidationFinding>>();
  const rollWide: Array<ValidationFinding> = [];

  for (const finding of findings) {
    if (isRollWideFinding(finding)) {
      rollWide.push(finding);
    }

    for (const topicId of finding.topic_ids) {
      const existing = byTopic.get(topicId);

      if (existing !== undefined) {
        existing.push(finding);
      } else {
        byTopic.set(topicId, [finding]);
      }
    }
  }

  return { byTopic, rollWide };
};
