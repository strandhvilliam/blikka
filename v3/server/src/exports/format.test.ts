import { expect, test } from "bun:test";
import {
  buildExportPlan,
  buildSubmissionsCsv,
  exportMetaObjectKey,
  exportPageObjectKey,
  extensionForContentType,
  paginateExportItems,
  sanitizePathSegment,
} from "./format.ts";

test("sanitizePathSegment removes path separators, control chars, dots, and Windows reserved names", () => {
  expect(sanitizePathSegment("../secret/name:2026?", "fallback")).toBe("secret name 2026");
  expect(sanitizePathSegment("  ...  ", "fallback")).toBe("fallback");
  expect(sanitizePathSegment("CON", "fallback")).toBe("CON_");
  expect(sanitizePathSegment("Åsa Öberg", "fallback")).toBe("Åsa Öberg");
});

test("extensionForContentType maps common image and metadata types", () => {
  expect(extensionForContentType("image/jpeg")).toBe(".jpg");
  expect(extensionForContentType("image/jpeg; charset=binary")).toBe(".jpg");
  expect(extensionForContentType("image/png")).toBe(".png");
  expect(extensionForContentType("image/heic")).toBe(".heic");
  expect(extensionForContentType("application/pdf")).toBe(".pdf");
  expect(extensionForContentType("application/octet-stream")).toBe(".bin");
});

test("exportPageObjectKey pads page numbers to four digits", () => {
  expect(exportPageObjectKey("comp-1", "exp-1", 0)).toBe("exports/comp-1/exp-1/pages/0000.json");
  expect(exportPageObjectKey("comp-1", "exp-1", 42)).toBe("exports/comp-1/exp-1/pages/0042.json");
  expect(exportMetaObjectKey("comp-1", "exp-1", "submissions.csv")).toBe("exports/comp-1/exp-1/meta/submissions.csv");
});

test("buildExportPlan organizes by participant, deduplicates case-insensitively, and supports anonymization", () => {
  const photos = [
    {
      submissionId: "sub-2",
      participantId: "p-1",
      participantReference: 7,
      participantName: "Ada Lovelace",
      participantEmail: "ada@example.com",
      className: "24h",
      divisionName: "Digital",
      topicPosition: 2,
      topicName: "Dawn",
      objectKey: "photos/c/p1/2",
      contentType: "image/jpeg",
      byteSize: 2000,
      exif: null,
      submittedAt: new Date("2026-12-20T10:00:00.000Z"),
    },
    {
      submissionId: "sub-1",
      participantId: "p-1",
      participantReference: 7,
      participantName: "Ada Lovelace",
      participantEmail: "ada@example.com",
      className: "24h",
      divisionName: "Digital",
      topicPosition: 1,
      topicName: "Shadow / Light",
      objectKey: "photos/c/p1/1",
      contentType: "image/jpeg",
      byteSize: 1500,
      exif: {
        width: 4000,
        height: 3000,
        taken_at: "2026-12-20T09:15:00.000Z",
        raw_taken_at: "2026:12:20 10:15:00",
        taken_at_offset: "+01:00",
        camera: "Fujifilm X-T5",
        make: "Fujifilm",
        model: "X-T5",
        lens: null,
        focal_length: 35,
        focal_length_35mm: 52,
        aperture: 2,
        shutter_speed: "1/250",
        iso: 400,
        exposure_bias: null,
        flash: null,
        white_balance: null,
        color_space: "sRGB",
        orientation: 1,
        software: null,
        gps_latitude: null,
        gps_longitude: null,
      },
      submittedAt: new Date("2026-12-20T09:20:00.000Z"),
    },
  ];

  const contactSheets = [
    {
      participantId: "p-1",
      participantReference: 7,
      participantName: "Ada Lovelace",
      className: "24h",
      paperSize: "a4" as const,
      objectKey: "contact-sheets/c/p1/a4.pdf",
      byteSize: 5000,
    },
  ];

  const named = buildExportPlan({
    competitionSlug: "stockholm-2026",
    referenceFormat: { referencePrefix: "BM", referenceDigits: 4 },
    layout: "by_participant",
    anonymize: false,
    photos,
    contactSheets,
  });

  expect(named.items.map((item) => item.path)).toEqual([
    "stockholm-2026/24h/BM-0007/01.jpg",
    "stockholm-2026/24h/BM-0007/02.jpg",
    "stockholm-2026/24h/BM-0007/contact-sheet-a4.pdf",
  ]);

  const anonymousByTopic = buildExportPlan({
    competitionSlug: "stockholm-2026",
    referenceFormat: { referencePrefix: "BM", referenceDigits: 4 },
    layout: "by_topic",
    anonymize: true,
    photos,
    contactSheets,
  });

  expect(anonymousByTopic.items.map((item) => item.path)).toEqual([
    "stockholm-2026/01/24h/BM-0007.jpg",
    "stockholm-2026/02/24h/BM-0007.jpg",
    "stockholm-2026/contact-sheets/24h/BM-0007-a4.pdf",
  ]);

  const csvNamed = new TextDecoder().decode(
    buildSubmissionsCsv(named.photos, { referencePrefix: "BM", referenceDigits: 4 }, false),
  );

  expect(csvNamed).toContain("participant_name,participant_email");
  expect(csvNamed).toContain("Ada Lovelace");
  expect(csvNamed).toContain("Fujifilm X-T5");

  const csvAnon = new TextDecoder().decode(
    buildSubmissionsCsv(anonymousByTopic.photos, { referencePrefix: "BM", referenceDigits: 4 }, true),
  );

  expect(csvAnon).not.toContain("Ada Lovelace");
  expect(csvAnon).not.toContain("ada@example.com");
  expect(csvAnon).toContain("BM-0007");
});

test("buildExportPlan handles duplicate paths case-insensitively and paginates items", () => {
  const duplicatePhotos = [
    {
      submissionId: "a",
      participantId: "p-1",
      participantReference: 1,
      participantName: "Ada",
      participantEmail: "ada@example.com",
      className: null,
      divisionName: null,
      topicPosition: 1,
      topicName: "Light",
      objectKey: "k1",
      contentType: "image/jpeg",
      byteSize: 100,
      exif: null,
      submittedAt: new Date("2026-12-20T09:00:00.000Z"),
    },
    {
      submissionId: "b",
      participantId: "p-1",
      participantReference: 1,
      participantName: "Ada",
      participantEmail: "ada@example.com",
      className: null,
      divisionName: null,
      topicPosition: 1,
      topicName: "light",
      objectKey: "k2",
      contentType: "image/jpeg",
      byteSize: 200,
      exif: null,
      submittedAt: new Date("2026-12-20T09:01:00.000Z"),
    },
  ];

  const plan = buildExportPlan({
    competitionSlug: "summer-open",
    referenceFormat: { referencePrefix: null, referenceDigits: 3 },
    layout: "by_participant",
    anonymize: false,
    photos: duplicatePhotos,
    contactSheets: [],
  });

  expect(plan.items.map((item) => item.path)).toEqual(["summer-open/001/01.jpg", "summer-open/001/01-2.jpg"]);

  const pages = paginateExportItems(plan.items, 1);
  expect(pages).toHaveLength(2);
  expect(pages[0]?.[0]?.path).toBe("summer-open/001/01.jpg");
  expect(pages[1]?.[0]?.path).toBe("summer-open/001/01-2.jpg");
});
