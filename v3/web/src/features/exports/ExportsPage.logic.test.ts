import { expect, test } from "bun:test";
import {
  buildCliPullCommand,
  buildExportTreePreview,
  describeExportIncludes,
  describeExportScope,
  formatExportBytes,
  isExportExpired,
  isExportExpiringSoon,
  sampleParticipantReference,
} from "./ExportsPage.logic.ts";

test("formatExportBytes renders readable byte sizes", () => {
  expect(formatExportBytes(0)).toBe("0 B");
  expect(formatExportBytes(840)).toBe("840 B");
  expect(formatExportBytes(1024 * 1024 * 25)).toBe("25.0 MB");
  expect(formatExportBytes(1024 ** 3 * 114.2)).toBe("114.2 GB");
});

test("buildCliPullCommand omits default production API URL and includes custom API URLs", () => {
  expect(
    buildCliPullCommand({
      token: "blk_exp_123",
      apiUrl: "https://api.blikka.se",
    }),
  ).toBe("npx @blikka/cli export pull blk_exp_123");

  expect(
    buildCliPullCommand({
      token: "blk_exp_123",
      apiUrl: "http://localhost:8787/",
    }),
  ).toBe("npx @blikka/cli export pull blk_exp_123 --api http://localhost:8787");
});

test("describeExportScope resolves names for class, topic, and round scopes", () => {
  const lookups = {
    classes: [{ id: "c1", name: "24h" }],
    topics: [{ id: "t1", name: "Morning Light", position: 1 }],
    rounds: [{ id: "r1", name: "Final Jury" }],
  };

  expect(describeExportScope({ scope: "all", scope_id: null }, lookups)).toBe("All photos");
  expect(describeExportScope({ scope: "class", scope_id: "c1" }, lookups)).toBe("Class: 24h");
  expect(describeExportScope({ scope: "topic", scope_id: "t1" }, lookups)).toBe("Topic 01: Morning Light");
  expect(describeExportScope({ scope: "round", scope_id: "r1" }, lookups)).toBe("Round: Final Jury");
});

test("isExportExpired and isExportExpiringSoon classify expiry windows", () => {
  const nowMs = Date.parse("2026-12-20T13:00:00.000Z");

  expect(isExportExpired({ expires_at: "2026-12-20T12:00:00.000Z" }, nowMs)).toBe(true);
  expect(isExportExpired({ expires_at: "2026-12-27T12:00:00.000Z" }, nowMs)).toBe(false);

  expect(isExportExpiringSoon({ expires_at: "2026-12-20T12:00:00.000Z" }, nowMs)).toBe(false);
  expect(isExportExpiringSoon({ expires_at: "2026-12-21T10:00:00.000Z" }, nowMs)).toBe(true);
  expect(isExportExpiringSoon({ expires_at: "2026-12-27T12:00:00.000Z" }, nowMs)).toBe(false);
});

test("sampleParticipantReference formats prefix and digits", () => {
  expect(sampleParticipantReference({ referencePrefix: null, referenceDigits: null })).toBe("0001");
  expect(sampleParticipantReference({ referencePrefix: "BM", referenceDigits: 3 }, 2)).toBe("BM-002");
});

test("buildExportTreePreview expands every folder level and included files", () => {
  expect(
    buildExportTreePreview({
      slug: "stockholm-2026",
      layout: "by_participant",
      sampleClassName: "24h",
      sampleReference: "0001",
      secondReference: "0002",
      sampleTopicPosition: "01",
      secondTopicPosition: "02",
      includeMetadataCsv: true,
      anonymize: true,
      includeContactSheets: true,
    }),
  ).toEqual([
    { text: "stockholm-2026/" },
    { text: "├── submissions.csv", note: "names & emails omitted" },
    { text: "└── 24h/" },
    { text: "    └── 0001/" },
    { text: "        ├── 01.jpg" },
    { text: "        ├── 02.jpg" },
    { text: "        └── contact-sheet-a4.pdf" },
  ]);

  expect(
    buildExportTreePreview({
      slug: "stockholm-2026",
      layout: "by_topic",
      sampleClassName: "24h",
      sampleReference: "0001",
      secondReference: "0002",
      sampleTopicPosition: "03",
      secondTopicPosition: null,
      includeMetadataCsv: false,
      anonymize: false,
      includeContactSheets: true,
    }),
  ).toEqual([
    { text: "stockholm-2026/" },
    { text: "├── contact-sheets/" },
    { text: "│   └── 24h/" },
    { text: "│       └── 0001-a4.pdf" },
    { text: "└── 03/" },
    { text: "    └── 24h/" },
    { text: "        ├── 0001.jpg" },
    { text: "        └── 0002.jpg" },
  ]);
});

test("describeExportIncludes summarizes included add-ons", () => {
  expect(
    describeExportIncludes({
      include_metadata_csv: true,
      anonymize: false,
      include_contact_sheets: false,
    }),
  ).toBe("CSV");

  expect(
    describeExportIncludes({
      include_metadata_csv: true,
      anonymize: true,
      include_contact_sheets: true,
    }),
  ).toBe("Anonymized CSV, Contact sheets");

  expect(
    describeExportIncludes({
      include_metadata_csv: false,
      anonymize: true,
      include_contact_sheets: false,
    }),
  ).toBe("Photos only");
});
