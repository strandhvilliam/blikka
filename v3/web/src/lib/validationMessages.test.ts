import { expect, test } from "bun:test";
import { RECOMMENDED_VALIDATION_RULES } from "@blikka/photos/validate";
import {
  formatOrganizerFinding,
  formatParticipantFinding,
  groupFindingsByTopic,
  validateLivePhotos,
} from "./validationMessages.ts";

test("validateLivePhotos merges already-submitted remote photos with locally picked photos", () => {
  const competition = {
    opens_at: "2026-07-12T08:00:00.000Z",
    closes_at: "2026-07-12T18:00:00.000Z",
    validation_rules: RECOMMENDED_VALIDATION_RULES,
  };

  const topics = [
    {
      id: "t1",
      position: 1,
      opens_at: null,
      closes_at: null,
      photo: {
        id: "p1",
        content_type: "image/jpeg",
        byte_size: 2_500_000,
        etag: "etag-1",
        header_hash: "same-hash",
        exif: {
          camera: "Canon EOS R6",
          make: "Canon",
          model: "EOS R6",
          lens: null,
          focal_length: 35,
          focal_length_35mm: 35,
          aperture: 2.8,
          shutter_speed: "1/250",
          iso: 400,
          exposure_bias: 0,
          flash: null,
          white_balance: null,
          taken_at: "2026-07-12T10:00:00.000Z",
          raw_taken_at: "2026:07:12 12:00:00",
          software: null,
          width: 6000,
          height: 4000,
          orientation: 1,
        },
      },
    },
    {
      id: "t2",
      position: 2,
      opens_at: null,
      closes_at: null,
      photo: null,
    },
  ];

  const summary = validateLivePhotos(competition, topics, {
    t2: {
      file: { name: "IMG_0002.JPG", size: 2_500_000, type: "image/jpeg" },
      detectedType: "image/jpeg",
      headerHash: "same-hash",
      exif: {
        camera: "Sony A7 IV",
        make: "Sony",
        model: "A7 IV",
        lens: null,
        focal_length: 50,
        focal_length_35mm: 50,
        aperture: 2,
        shutter_speed: "1/500",
        iso: 200,
        exposure_bias: 0,
        flash: null,
        white_balance: null,
        taken_at: "2026-07-12T09:30:00.000Z",
        raw_taken_at: "2026:07:12 11:30:00",
        software: null,
        width: 7000,
        height: 4600,
        orientation: 1,
      },
    },
  });

  expect(summary.status).toBe("flagged");
  expect(summary.findings.map((finding) => finding.code).sort()).toEqual([
    "duplicate_photo",
    "multiple_devices",
    "out_of_order",
  ]);

  const grouped = groupFindingsByTopic(summary.findings);

  expect(grouped.rollWide).toHaveLength(3);
  expect(grouped.byTopic.get("t2")?.length).toBe(3);

  for (const finding of summary.findings) {
    expect(formatParticipantFinding(finding).length).toBeGreaterThan(0);
    expect(formatOrganizerFinding(finding, "Europe/Stockholm").length).toBeGreaterThan(0);
  }
});
