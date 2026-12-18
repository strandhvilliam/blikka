import { expect, test } from "bun:test";
import * as Arbitrary from "effect/Arbitrary";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { PhotoExif } from "./exifSchema.ts";
import {
  DEFAULT_DISABLED_VALIDATION_RULES,
  findingSignature,
  mergeWithDefaultRules,
  type PhotoValidationEntry,
  RECOMMENDED_VALIDATION_RULES,
  summarizeFindings,
  validatePhotoSet,
  ValidationFindingDetails,
  type ValidationRule,
  ValidationRules,
} from "./validate.ts";

const makeExif = (overrides: Partial<PhotoExif> = {}): PhotoExif => ({
  camera: "Fujifilm X-T5",
  make: "FUJIFILM",
  model: "X-T5",
  lens: "XF23mmF2",
  body_serial_number: "SN-1001",
  focal_length: 23,
  focal_length_35mm: 35,
  aperture: 2.8,
  shutter_speed: "1/250",
  iso: 400,
  exposure_bias: 0,
  flash: "Off",
  white_balance: "Auto",
  taken_at: "2026-07-12T10:30:00.000Z",
  raw_taken_at: "2026:07:12 12:30:00",
  modified_at: "2026-07-12T10:30:00.000Z",
  software: "Digital Camera X-T5 Ver3.00",
  xmp_creator_tool: null,
  xmp_edited: null,
  digital_source_type: null,
  width: 6240,
  height: 4160,
  exif_width: 6240,
  exif_height: 4160,
  orientation: 1,
  exif_tag_count: 32,
  ...overrides,
});

const makeEntry = (
  topicId: string,
  position: number,
  overrides: Partial<PhotoValidationEntry> = {},
): PhotoValidationEntry => ({
  topic_id: topicId,
  position,
  photo_id: `photo-${topicId}`,
  content_type: "image/jpeg",
  byte_size: 4_500_000 + position * 1000,
  header_hash: `hash-${topicId}`,
  exif: makeExif({
    taken_at: new Date(Date.parse("2026-07-12T10:00:00.000Z") + position * 15 * 60_000).toISOString(),
    modified_at: new Date(Date.parse("2026-07-12T10:00:00.000Z") + position * 15 * 60_000).toISOString(),
  }),
  ...overrides,
});

const competitionWindow = {
  opens_at: "2026-07-12T10:00:00.000Z",
  closes_at: "2026-07-12T18:00:00.000Z",
};

test("returns status none when no rules are enabled or there are no photos", () => {
  const noRules = validatePhotoSet({
    rules: DEFAULT_DISABLED_VALIDATION_RULES,
    competition: competitionWindow,
    entries: [makeEntry("t1", 1)],
  });

  expect(noRules.status).toBe("none");
  expect(noRules.findings).toEqual([]);

  const noPhotos = validatePhotoSet({
    rules: RECOMMENDED_VALIDATION_RULES,
    competition: competitionWindow,
    entries: [],
  });

  expect(noPhotos.status).toBe("none");
  expect(noPhotos.findings).toEqual([]);
});

test("clean digital roll passes all recommended rules", () => {
  const result = validatePhotoSet({
    rules: RECOMMENDED_VALIDATION_RULES,
    competition: competitionWindow,
    entries: [makeEntry("t1", 1), makeEntry("t2", 2), makeEntry("t3", 3)],
  });

  expect(result.status).toBe("passed");
  expect(result.findings).toEqual([]);
  expect(result.failed_count).toBe(0);
  expect(result.unverified_count).toBe(0);
});

test("missing_exif warns without blocking and puts the participant in unverified status", () => {
  const result = validatePhotoSet({
    rules: RECOMMENDED_VALIDATION_RULES,
    competition: competitionWindow,
    entries: [makeEntry("t1", 1), makeEntry("t2", 2, { exif: null })],
  });

  expect(result.status).toBe("unverified");
  expect(result.failed_count).toBe(0);
  expect(result.blocking_count).toBe(0);
  expect(result.unverified_count).toBe(1);
  expect(result.findings).toHaveLength(1);
  expect(result.findings[0]?.code).toBe("missing_exif");
  expect(result.findings[0]?.outcome).toBe("not_run");
  expect(result.findings[0]?.severity).toBe("warning");

  const missingDetails = result.findings[0]?.details;

  expect(ValidationFindingDetails.guards.missing_exif(missingDetails)).toBe(true);

  if (ValidationFindingDetails.guards.missing_exif(missingDetails)) {
    expect(missingDetails.skipped_rules).toContain("within_timeframe");
    expect(missingDetails.skipped_rules).toContain("same_device");
  }
});

test("within_timeframe checks topic windows with grace margin and detects constant camera clock offset", () => {
  const rules: ReadonlyArray<ValidationRule> = [
    { rule: "within_timeframe", enabled: true, severity: "warning", grace_minutes: 10 },
  ];

  // 8 minutes early is within the 10-minute grace window.
  const insideGrace = validatePhotoSet({
    rules,
    competition: competitionWindow,
    entries: [makeEntry("t1", 1, { exif: makeExif({ taken_at: "2026-07-12T09:52:00.000Z" }) })],
  });

  expect(insideGrace.status).toBe("passed");

  // Topic-specific window overrides competition window.
  const outsideTopicWindow = validatePhotoSet({
    rules,
    competition: competitionWindow,
    entries: [
      makeEntry("t1", 1, {
        topic_opens_at: "2026-07-12T10:00:00.000Z",
        topic_closes_at: "2026-07-12T11:00:00.000Z",
        exif: makeExif({ taken_at: "2026-07-12T11:25:00.000Z" }),
      }),
    ],
  });

  expect(outsideTopicWindow.status).toBe("flagged");
  expect(outsideTopicWindow.findings.map((finding) => finding.code)).toEqual(["outside_timeframe"]);

  // All photos shifted by +2 hours triggers constant clock-offset hint.
  const dstShifted = validatePhotoSet({
    rules,
    competition: {
      opens_at: "2026-07-12T10:00:00.000Z",
      closes_at: "2026-07-12T12:00:00.000Z",
    },
    entries: [
      makeEntry("t1", 1, { exif: makeExif({ taken_at: "2026-07-12T12:30:00.000Z" }) }),
      makeEntry("t2", 2, { exif: makeExif({ taken_at: "2026-07-12T13:15:00.000Z" }) }),
    ],
  });

  expect(dstShifted.status).toBe("flagged");

  const offsetHint = dstShifted.findings.find((finding) => finding.code === "clock_offset_suspected");

  expect(offsetHint).toBeDefined();
  expect(offsetHint?.details).toEqual(ValidationFindingDetails.cases.clock_offset_suspected.make({ offset_hours: 2 }));
});

test("within_timeframe does not infer a clock offset when the window is open-ended", () => {
  const rules: ReadonlyArray<ValidationRule> = [
    { rule: "within_timeframe", enabled: true, severity: "warning", grace_minutes: 10 },
  ];

  const openEnded = validatePhotoSet({
    rules,
    competition: {
      opens_at: "2026-07-12T10:00:00.000Z",
      closes_at: null,
    },
    entries: [
      makeEntry("t1", 1, { exif: makeExif({ taken_at: "2026-07-12T08:00:00.000Z" }) }),
      makeEntry("t2", 2, { exif: makeExif({ taken_at: "2026-07-12T08:30:00.000Z" }) }),
    ],
  });

  expect(openEnded.status).toBe("flagged");
  expect(openEnded.findings.map((finding) => finding.code)).toEqual(["outside_timeframe", "outside_timeframe"]);
});

test("chronological_order allows equal seconds, reports exact out-of-order pairs, and keeps checking past missing timestamps", () => {
  const rules: ReadonlyArray<ValidationRule> = [{ rule: "chronological_order", enabled: true, severity: "error" }];

  const sameSecond = validatePhotoSet({
    rules,
    competition: competitionWindow,
    entries: [
      makeEntry("t1", 1, { exif: makeExif({ taken_at: "2026-07-12T10:30:00.000Z" }) }),
      makeEntry("t2", 2, { exif: makeExif({ taken_at: "2026-07-12T10:30:00.000Z" }) }),
    ],
  });

  expect(sameSecond.status).toBe("passed");

  const outOfOrder = validatePhotoSet({
    rules,
    competition: competitionWindow,
    entries: [
      makeEntry("t1", 1, { exif: makeExif({ taken_at: "2026-07-12T11:00:00.000Z" }) }),
      makeEntry("t2", 2, { exif: makeExif({ taken_at: null }) }),
      makeEntry("t3", 3, { exif: makeExif({ taken_at: "2026-07-12T10:45:00.000Z" }) }),
    ],
  });

  expect(outOfOrder.status).toBe("flagged");
  expect(outOfOrder.blocking_count).toBe(1);

  const pair = outOfOrder.findings.find((finding) => finding.code === "out_of_order");

  expect(pair?.topic_ids).toEqual(["t1", "t3"]);
  expect(outOfOrder.findings.some((finding) => finding.code === "missing_timestamp")).toBe(true);
});

test("same_device normalizes corporate suffixes, ignores lens changes, and respects match_serial", () => {
  const withoutSerial: ReadonlyArray<ValidationRule> = [
    { rule: "same_device", enabled: true, severity: "warning", match_serial: false },
  ];

  // Different corporate suffix and different smartphone lens still count as the same device.
  const sameNormalized = validatePhotoSet({
    rules: withoutSerial,
    competition: competitionWindow,
    entries: [
      makeEntry("t1", 1, {
        exif: makeExif({ make: "NIKON CORPORATION", model: "NIKON Z 6", lens: "24-70mm", body_serial_number: "A1" }),
      }),
      makeEntry("t2", 2, {
        exif: makeExif({ make: "Nikon", model: "Z 6", lens: "50mm", body_serial_number: "B2" }),
      }),
    ],
  });

  expect(sameNormalized.status).toBe("passed");

  // Enabling match_serial distinguishes two Z 6 bodies with different serials.
  const withSerial = validatePhotoSet({
    rules: [{ rule: "same_device", enabled: true, severity: "warning", match_serial: true }],
    competition: competitionWindow,
    entries: [
      makeEntry("t1", 1, { exif: makeExif({ make: "Nikon", model: "Z 6", body_serial_number: "A1" }) }),
      makeEntry("t2", 2, { exif: makeExif({ make: "Nikon", model: "Z 6", body_serial_number: "B2" }) }),
    ],
  });

  expect(withSerial.status).toBe("flagged");
  expect(withSerial.findings[0]?.code).toBe("multiple_devices");
  expect(withSerial.findings[0]?.details).toEqual(
    ValidationFindingDetails.cases.multiple_devices.make({
      devices: ["Nikon Z 6 (A1)", "Nikon Z 6 (B2)"],
    }),
  );
});

test("editing_indicators catches software, XMP edit markers, AI digital source, modify delay, and crop mismatch", () => {
  const rules: ReadonlyArray<ValidationRule> = [
    { rule: "editing_indicators", enabled: true, severity: "warning", max_modify_delay_minutes: 60 },
  ];

  const edited = validatePhotoSet({
    rules,
    competition: competitionWindow,
    entries: [
      makeEntry("t1", 1, {
        exif: makeExif({
          software: "Adobe Lightroom Classic 14.0",
          xmp_edited: true,
          digital_source_type: "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia",
          taken_at: "2026-07-12T10:00:00.000Z",
          modified_at: "2026-07-12T12:30:00.000Z",
          width: 4000,
          height: 3000,
          exif_width: 6240,
          exif_height: 4160,
        }),
      }),
    ],
  });

  expect(edited.status).toBe("flagged");
  expect(edited.findings.map((finding) => finding.code).sort()).toEqual([
    "ai_generated_marker",
    "dimension_mismatch",
    "editing_software",
    "modified_after_capture",
    "xmp_edited",
  ]);

  // Rotated EXIF dimensions (width/height swapped) must NOT false-positive as cropped.
  const rotatedOriginal = validatePhotoSet({
    rules,
    competition: competitionWindow,
    entries: [
      makeEntry("t1", 1, {
        exif: makeExif({ width: 4160, height: 6240, exif_width: 6240, exif_height: 4160, orientation: 6 }),
      }),
    ],
  });

  expect(rotatedOriginal.status).toBe("passed");
});

test("no_duplicate_photos matches submitted and locally picked copies via byte_size + header_hash", () => {
  const rules: ReadonlyArray<ValidationRule> = [{ rule: "no_duplicate_photos", enabled: true, severity: "error" }];

  const result = validatePhotoSet({
    rules,
    competition: competitionWindow,
    entries: [
      makeEntry("t1", 1, { etag: "r2-etag-1", byte_size: 2_000_000, header_hash: "same-sha256" }),
      makeEntry("t2", 2, { photo_id: null, etag: null, byte_size: 2_000_000, header_hash: "same-sha256" }),
    ],
  });

  expect(result.status).toBe("flagged");
  expect(result.blocking_count).toBe(1);
  expect(result.findings[0]?.code).toBe("duplicate_photo");
  expect(result.findings[0]?.topic_ids).toEqual(["t1", "t2"]);
});

test("min_resolution, allowed_formats, and rapid_fire evaluate independently", () => {
  const rules: ReadonlyArray<ValidationRule> = [
    { rule: "min_resolution", enabled: true, severity: "warning", min_long_edge_px: 1600 },
    { rule: "allowed_formats", enabled: true, severity: "error", formats: ["image/jpeg"] },
    { rule: "rapid_fire", enabled: true, severity: "warning", min_gap_seconds: 10 },
  ];

  const result = validatePhotoSet({
    rules,
    competition: competitionWindow,
    entries: [
      makeEntry("t1", 1, {
        content_type: "image/png",
        exif: makeExif({
          width: 1024,
          height: 768,
          exif_width: 1024,
          exif_height: 768,
          taken_at: "2026-07-12T10:10:00.000Z",
        }),
      }),
      makeEntry("t2", 2, {
        content_type: "image/jpeg",
        exif: makeExif({ taken_at: "2026-07-12T10:10:03.000Z" }),
      }),
    ],
  });

  expect(result.status).toBe("flagged");
  expect(result.findings.map((finding) => finding.code).sort()).toEqual([
    "format_not_allowed",
    "rapid_fire",
    "resolution_too_low",
  ]);
});

test("summarizeFindings treats overruled findings as resolved and findingSignature is order-independent", () => {
  const sigA = findingSignature({
    rule: "no_duplicate_photos",
    code: "duplicate_photo",
    topic_ids: ["t1", "t2"],
    photo_ids: ["p2", "p1"],
  });

  const sigB = findingSignature({
    rule: "no_duplicate_photos",
    code: "duplicate_photo",
    topic_ids: ["t2", "t1"],
    photo_ids: ["p1", "p2"],
  });

  expect(sigA).toBe(sigB);

  const summary = summarizeFindings(
    [
      { outcome: "failed", severity: "warning", topic_ids: ["t1"], overruled_at: "2026-07-12T14:00:00.000Z" },
      { outcome: "not_run", severity: "warning", topic_ids: ["t2"], overruled_at: null },
    ],
    true,
    true,
  );

  expect(summary.status).toBe("unverified");
  expect(summary.failed_count).toBe(0);
  expect(summary.unverified_count).toBe(1);
});

test("mergeWithDefaultRules preserves configured rules and fills missing rules as disabled", () => {
  const merged = mergeWithDefaultRules([{ rule: "same_device", enabled: true, severity: "error", match_serial: true }]);

  expect(merged).toHaveLength(DEFAULT_DISABLED_VALIDATION_RULES.length);

  const sameDevice = merged.find((rule) => rule.rule === "same_device");

  expect(sameDevice).toEqual({ rule: "same_device", enabled: true, severity: "error", match_serial: true });
  expect(merged.filter((rule) => rule.enabled)).toHaveLength(1);
});

test("property: validatePhotoSet is order-independent on input entry order and counts match findings", async () => {
  const EntryArb = Schema.Struct({
    topic_id: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(8)),
    position: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(24)),
    has_exif: Schema.Boolean,
    offset_minutes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(-120), Schema.isLessThanOrEqualTo(600)),
  });

  const InputArb = Schema.Struct({
    rules: ValidationRules.check(Schema.isMaxLength(6)),
    entries: Schema.Array(EntryArb).check(Schema.isMaxLength(8)),
  });

  const result = await Effect.runPromise(
    Arbitrary.checkEffect(
      Arbitrary.schema(InputArb),
      ({ rules, entries }) => {
        const uniqueByPos = new Map<number, PhotoValidationEntry>();

        for (const [index, raw] of entries.entries()) {
          if (uniqueByPos.has(raw.position)) {
            continue;
          }

          const takenAt = new Date(Date.parse("2026-07-12T10:00:00.000Z") + raw.offset_minutes * 60_000).toISOString();

          uniqueByPos.set(raw.position, {
            topic_id: `${raw.topic_id}-${index}`,
            position: raw.position,
            photo_id: `p-${index}`,
            content_type: "image/jpeg",
            byte_size: 2_000_000 + index,
            header_hash: `h-${index}`,
            exif: raw.has_exif ? makeExif({ taken_at: takenAt, modified_at: takenAt }) : null,
          });
        }

        const forward = Array.from(uniqueByPos.values());
        const reversed = [...forward].reverse();

        const a = validatePhotoSet({ rules, competition: competitionWindow, entries: forward });
        const b = validatePhotoSet({ rules, competition: competitionWindow, entries: reversed });

        const failedCount = a.findings.filter((finding) => finding.outcome === "failed").length;

        return a.status === b.status && a.findings.length === b.findings.length && a.failed_count === failedCount;
      },
      { runs: 100, seed: "blikka-photos-validate-prop" },
    ),
  );

  const failure = Arbitrary.formatCheckFailure(result);

  if (failure !== undefined) {
    throw new Error(failure);
  }
});
