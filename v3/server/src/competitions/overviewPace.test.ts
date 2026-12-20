import { describe, expect, test } from "bun:test";
import {
  buildOverviewPace,
  computeUploadRatePerMin,
  OVERVIEW_PACE_BUCKET_MS,
  summarizePeerScores,
} from "./overviewPace.ts";

const bucketOf = (iso: string) => Math.floor(new Date(iso).getTime() / OVERVIEW_PACE_BUCKET_MS);

describe("computeUploadRatePerMin", () => {
  test("returns 0 for non-positive counts and rounds to one decimal place", () => {
    expect(computeUploadRatePerMin(0)).toBe(0);
    expect(computeUploadRatePerMin(15, 15)).toBe(1);
    expect(computeUploadRatePerMin(6, 15)).toBe(0.4);
    expect(computeUploadRatePerMin(35, 15)).toBe(2.3);
  });
});

describe("buildOverviewPace", () => {
  test("returns empty when unopened and no uploads exist", () => {
    const pace = buildOverviewPace({
      opensAt: new Date("2026-06-14T14:00:00Z"),
      closesAt: new Date("2026-06-14T18:00:00Z"),
      timeZone: "UTC",
      now: new Date("2026-06-14T12:00:00Z"),
      uploadBuckets: [],
      errorBuckets: [],
    });

    expect(pace).toEqual([]);
  });

  test("builds 30-minute past, current, and future buckets with running cumulative totals and errors", () => {
    const pace = buildOverviewPace({
      opensAt: new Date("2026-06-14T10:00:00Z"),
      closesAt: new Date("2026-06-14T12:00:00Z"),
      timeZone: "UTC",
      now: new Date("2026-06-14T11:10:00Z"),
      uploadBuckets: [
        { bucket: bucketOf("2026-06-14T10:15:00Z"), count: 4 },
        { bucket: bucketOf("2026-06-14T11:05:00Z"), count: 3 },
      ],
      errorBuckets: [{ bucket: bucketOf("2026-06-14T10:20:00Z"), count: 1 }],
    });

    expect(pace).toEqual([
      { id: "2026-06-14T10:00:00.000Z", label: "10:00", uploads: 4, cumulative: 4, errors: 1, state: "past" },
      { id: "2026-06-14T10:30:00.000Z", label: "10:30", uploads: 0, cumulative: 4, errors: 0, state: "past" },
      { id: "2026-06-14T11:00:00.000Z", label: "11:00", uploads: 3, cumulative: 7, errors: 0, state: "current" },
      { id: "2026-06-14T11:30:00.000Z", label: "11:30", uploads: 0, cumulative: null, errors: 0, state: "future" },
    ]);
  });

  test("clamps long events to 24 buckets while preserving prior cumulative uploads", () => {
    const opensAt = new Date("2026-06-14T00:00:00Z");
    const closesAt = new Date("2026-06-15T00:00:00Z");

    const pace = buildOverviewPace({
      opensAt,
      closesAt,
      timeZone: "UTC",
      now: new Date("2026-06-14T20:10:00Z"),
      uploadBuckets: [
        { bucket: bucketOf("2026-06-14T01:00:00Z"), count: 50 },
        { bucket: bucketOf("2026-06-14T20:05:00Z"), count: 5 },
      ],
      errorBuckets: [],
    });

    expect(pace).toHaveLength(24);
    const current = pace.find((b) => b.state === "current");
    expect(current).toMatchObject({ label: "20:00", uploads: 5, cumulative: 55 });
  });
});

describe("summarizePeerScores", () => {
  test("detects ties on top_picks when favorite picks exist, otherwise on picks", () => {
    expect(summarizePeerScores([])).toEqual({ tiedAtTop: false, topScore: 0 });
    expect(
      summarizePeerScores([
        { picks: 3, topPicks: 0 },
        { picks: 3, topPicks: 0 },
        { picks: 1, topPicks: 0 },
      ]),
    ).toEqual({ tiedAtTop: true, topScore: 3 });

    expect(
      summarizePeerScores([
        { picks: 4, topPicks: 2 },
        { picks: 3, topPicks: 1 },
      ]),
    ).toEqual({ tiedAtTop: false, topScore: 2 });

    expect(
      summarizePeerScores([
        { picks: 2, topPicks: 2 },
        { picks: 5, topPicks: 2 },
      ]),
    ).toEqual({ tiedAtTop: true, topScore: 2 });
  });
});
