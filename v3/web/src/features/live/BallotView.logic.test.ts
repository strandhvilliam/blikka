import { describe, expect, test } from "bun:test";
import type { BallotDetail, BallotVote } from "@/api/ballots.ts";
import {
  ballotProgress,
  clampIndex,
  contactSheetGrid,
  distinctTopics,
  entryImageUrl,
  filterEntries,
  filterKey,
  initialWheelPagerState,
  parseFilterKey,
  progressSegments,
  shouldUseDeck,
  stepScore,
  stepWheelPager,
} from "./BallotView.logic.ts";

const entries: BallotDetail["entries"] = [
  { id: "e1", number: 1, photos: [{ submission_id: "s1", topic_name: "Spegling", topic_position: 2 }] },
  { id: "e2", number: 2, photos: [{ submission_id: "s2", topic_name: "Morgonljus", topic_position: 1 }] },
  { id: "e3", number: 3, photos: [{ submission_id: "s3", topic_name: "Spegling", topic_position: 2 }] },
  { id: "e4", number: 4, photos: [{ submission_id: "s4", topic_name: "Skuggor", topic_position: 4 }] },
];

const votes: BallotVote[] = [
  { entry_id: "e1", value: 5, favorite: false, note: "Great light" },
  { entry_id: "e2", value: 3, favorite: true, note: null },
];

const votesById = new Map(votes.map((vote) => [vote.entry_id, vote]));

describe("BallotView.logic", () => {
  test("distinctTopics sorts unique topics by position", () => {
    expect(distinctTopics(entries)).toEqual([
      { position: 1, name: "Morgonljus" },
      { position: 2, name: "Spegling" },
      { position: 4, name: "Skuggor" },
    ]);
  });

  test("filterEntries handles status, score, saved bookmarks, and topic filters", () => {
    const saved = new Set(["e3", "e4"]);

    expect(filterEntries(entries, votesById, saved, { kind: "all" }, null).map((e) => e.id)).toEqual([
      "e1",
      "e2",
      "e3",
      "e4",
    ]);
    expect(filterEntries(entries, votesById, saved, { kind: "unvoted" }, null).map((e) => e.id)).toEqual(["e3", "e4"]);
    expect(filterEntries(entries, votesById, saved, { kind: "voted" }, null).map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(filterEntries(entries, votesById, saved, { kind: "favorite" }, null).map((e) => e.id)).toEqual(["e2"]);
    expect(filterEntries(entries, votesById, saved, { kind: "saved" }, null).map((e) => e.id)).toEqual(["e3", "e4"]);
    expect(filterEntries(entries, votesById, saved, { kind: "score", value: 5 }, null).map((e) => e.id)).toEqual([
      "e1",
    ]);
    expect(filterEntries(entries, votesById, saved, { kind: "all" }, 2).map((e) => e.id)).toEqual(["e1", "e3"]);
    expect(filterEntries(entries, votesById, saved, { kind: "unvoted" }, 2).map((e) => e.id)).toEqual(["e3"]);
  });

  test("filterKey and parseFilterKey round-trip valid values", () => {
    expect(parseFilterKey(filterKey({ kind: "score", value: 8 }))).toEqual({ kind: "score", value: 8 });
    expect(parseFilterKey(filterKey({ kind: "saved" }))).toEqual({ kind: "saved" });
    expect(parseFilterKey("score:99")).toEqual({ kind: "all" });
    expect(parseFilterKey("unknown")).toEqual({ kind: "all" });
  });

  test("clampIndex stays in range even when filtered list shrinks", () => {
    expect(clampIndex(4, 2)).toBe(1);
    expect(clampIndex(-1, 2)).toBe(0);
    expect(clampIndex(3, 0)).toBe(0);
  });

  test("stepScore adjusts ratings cleanly within scale and clears below 1", () => {
    expect(stepScore(null, 1, 5)).toBe(1);
    expect(stepScore(null, -1, 5)).toBeNull();
    expect(stepScore(1, -1, 5)).toBeNull();
    expect(stepScore(5, 1, 5)).toBe(5);
    expect(stepScore(9, 1, 10)).toBe(10);
  });

  test("ballotProgress caps pick target at entry count and resolves favorite entry", () => {
    const detail: BallotDetail = {
      ballot: {
        id: "b1",
        round_id: "r1",
        round_name: "Shortlist",
        target: "photo",
        rules: { method: "pick", max_votes: 10, favorite: true },
        topic_id: null,
        topic_name: null,
        topic_position: null,
        class_id: null,
        class_name: null,
        division_id: null,
        division_name: null,
        juror_note: null,
        opens_at: "2026-12-01T10:00:00.000Z",
        closes_at: null,
        competition_id: "c1",
        competition_name: "Höstsalong",
        time_zone: "Europe/Stockholm",
        votes: 2,
        submitted_at: null,
      },
      entries,
      votes,
    };

    const progress = ballotProgress(detail);

    expect(progress.target).toBe(4);
    expect(progress.voted).toBe(2);
    expect(progress.remaining).toBe(2);
    expect(progress.complete).toBe(false);
    expect(progress.favoriteEntry?.number).toBe(2);
  });

  test("shouldUseDeck opens swipe deck on mobile and darkroom studio on desktop", () => {
    expect(shouldUseDeck(false)).toBe(true);
    expect(shouldUseDeck(true)).toBe(false);
  });

  test("progressSegments uses one segment per item up to cap and buckets large rounds", () => {
    expect(progressSegments(4, 15)).toEqual({ count: 15, filled: 4 });
    expect(progressSegments(0, 15)).toEqual({ count: 15, filled: 0 });
    expect(progressSegments(1, 80, 24)).toEqual({ count: 24, filled: 1 });
    expect(progressSegments(40, 80, 24)).toEqual({ count: 24, filled: 12 });
    expect(progressSegments(80, 80, 24)).toEqual({ count: 24, filled: 24 });
    expect(progressSegments(0, 0)).toEqual({ count: 0, filled: 0 });
  });

  test("stepWheelPager advances once per hard trackpad flick and swallows noisy inertial decay", () => {
    const pager = initialWheelPagerState();
    // Includes a coalesced frame spike (12 -> 24) during decay that must not re-trigger.
    const hardFlick = [15, 45, 90, 80, 60, 40, 25, 12, 24, 15, 8, 4, 2, 1];
    const steps = hardFlick.map((delta, i) => stepWheelPager(pager, delta, 1000 + i * 24));

    expect(steps.filter((s) => s !== 0)).toEqual([1]);

    // A deliberate second flick after settling advances one more step.
    expect(stepWheelPager(pager, 30, 1600)).toBe(1);

    // Reversing direction immediately steps backward.
    expect(stepWheelPager(pager, -30, 1640)).toBe(-1);
  });

  test("contactSheetGrid and entryImageUrl return a single mock contact sheet image for series entries", () => {
    expect(contactSheetGrid(8)).toEqual({ columns: 4, rows: 2 });
    expect(contactSheetGrid(24)).toEqual({ columns: 6, rows: 4 });

    const seriesEntry: BallotDetail["entries"][number] = {
      id: "series-1",
      number: 7,
      photos: [
        { submission_id: "p1", topic_name: "Light & Air", topic_position: 1 },
        { submission_id: "p2", topic_name: "Shadows", topic_position: 2 },
      ],
    };

    const full = entryImageUrl(seriesEntry, true, "full");
    const thumb = entryImageUrl(seriesEntry, true, "thumb");

    expect(full).toStartWith("data:image/svg+xml;charset=utf-8,");
    expect(decodeURIComponent(full)).toContain("BLIKKA CONTACT SHEET · #07");
    expect(decodeURIComponent(full)).toContain("Light &amp; Air");
    expect(thumb).toStartWith("data:image/svg+xml;charset=utf-8,");
    expect(decodeURIComponent(thumb)).not.toContain("Light &amp; Air");
  });
});
