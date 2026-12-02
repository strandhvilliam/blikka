import { describe, expect, test } from "bun:test";
import type { BallotDetail, BallotVote } from "@/api/ballots.ts";
import {
  ballotProgress,
  clampIndex,
  distinctTopics,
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
  { submission_id: "s1", number: 1, topic_name: "Spegling", topic_position: 2 },
  { submission_id: "s2", number: 2, topic_name: "Morgonljus", topic_position: 1 },
  { submission_id: "s3", number: 3, topic_name: "Spegling", topic_position: 2 },
  { submission_id: "s4", number: 4, topic_name: "Skuggor", topic_position: 4 },
];

const votes: BallotVote[] = [
  { submission_id: "s1", value: 5, favorite: false, note: "Great light" },
  { submission_id: "s2", value: 3, favorite: true, note: null },
];

const votesById = new Map(votes.map((vote) => [vote.submission_id, vote]));

describe("BallotView.logic", () => {
  test("distinctTopics sorts unique topics by position", () => {
    expect(distinctTopics(entries)).toEqual([
      { position: 1, name: "Morgonljus" },
      { position: 2, name: "Spegling" },
      { position: 4, name: "Skuggor" },
    ]);
  });

  test("filterEntries handles status, score, saved bookmarks, and topic filters", () => {
    const saved = new Set(["s3", "s4"]);

    expect(filterEntries(entries, votesById, saved, { kind: "all" }, null).map((e) => e.submission_id)).toEqual([
      "s1",
      "s2",
      "s3",
      "s4",
    ]);
    expect(filterEntries(entries, votesById, saved, { kind: "unvoted" }, null).map((e) => e.submission_id)).toEqual([
      "s3",
      "s4",
    ]);
    expect(filterEntries(entries, votesById, saved, { kind: "voted" }, null).map((e) => e.submission_id)).toEqual([
      "s1",
      "s2",
    ]);
    expect(filterEntries(entries, votesById, saved, { kind: "favorite" }, null).map((e) => e.submission_id)).toEqual([
      "s2",
    ]);
    expect(filterEntries(entries, votesById, saved, { kind: "saved" }, null).map((e) => e.submission_id)).toEqual([
      "s3",
      "s4",
    ]);
    expect(
      filterEntries(entries, votesById, saved, { kind: "score", value: 5 }, null).map((e) => e.submission_id),
    ).toEqual(["s1"]);
    expect(filterEntries(entries, votesById, saved, { kind: "all" }, 2).map((e) => e.submission_id)).toEqual([
      "s1",
      "s3",
    ]);
    expect(filterEntries(entries, votesById, saved, { kind: "unvoted" }, 2).map((e) => e.submission_id)).toEqual([
      "s3",
    ]);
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
        rules: { method: "pick", max_votes: 10, favorite: true },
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

  test("shouldUseDeck opens full-bleed deck on mobile or single-pick and studio on desktop rating/shortlist", () => {
    expect(shouldUseDeck({ method: "pick", max_votes: 1, favorite: false }, true)).toBe(true);
    expect(shouldUseDeck({ method: "pick", max_votes: 1, favorite: false }, false)).toBe(true);
    expect(shouldUseDeck({ method: "rating", scale: 10 }, false)).toBe(true);
    expect(shouldUseDeck({ method: "rating", scale: 10 }, true)).toBe(false);
    expect(shouldUseDeck({ method: "pick", max_votes: 6, favorite: true }, true)).toBe(false);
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
});
