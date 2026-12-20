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
  moveInOrder,
  parseFilterKey,
  progressSegments,
  shouldUseDeck,
  sortedShortlist,
  stepStar,
  stepWheelPager,
} from "./BallotView.logic.ts";

const entries: BallotDetail["entries"] = [
  {
    id: "e1",
    number: 1,
    photos: [
      {
        submission_id: "s1",
        topic_name: "Spegling",
        topic_position: 2,
        thumb_url: "https://media.test/thumb/s1",
        view_url: "https://media.test/view/s1",
      },
    ],
  },
  {
    id: "e2",
    number: 2,
    photos: [
      {
        submission_id: "s2",
        topic_name: "Morgonljus",
        topic_position: 1,
        thumb_url: "https://media.test/thumb/s2",
        view_url: "https://media.test/view/s2",
      },
    ],
  },
  {
    id: "e3",
    number: 3,
    photos: [
      {
        submission_id: "s3",
        topic_name: "Spegling",
        topic_position: 2,
        thumb_url: "https://media.test/thumb/s3",
        view_url: "https://media.test/view/s3",
      },
    ],
  },
  {
    id: "e4",
    number: 4,
    photos: [
      {
        submission_id: "s4",
        topic_name: "Skuggor",
        topic_position: 4,
        thumb_url: "https://media.test/thumb/s4",
        view_url: "https://media.test/view/s4",
      },
    ],
  },
];

const votes: BallotVote[] = [
  { entry_id: "e1", rank: null, note: "Great light" },
  { entry_id: "e2", rank: 1, note: null },
];

const votesById = new Map(votes.map((vote) => [vote.entry_id, vote]));

const starsById = new Map<string, number>([
  ["e1", 5],
  ["e2", 3],
  ["e3", 4],
]);

describe("BallotView.logic", () => {
  test("distinctTopics sorts unique topics by position", () => {
    expect(distinctTopics(entries)).toEqual([
      { position: 1, name: "Morgonljus" },
      { position: 2, name: "Spegling" },
      { position: 4, name: "Skuggor" },
    ]);
  });

  test("filterEntries handles status, star thresholds, saved bookmarks, and topic filters", () => {
    const saved = new Set(["e3", "e4"]);

    expect(
      filterEntries(entries, votesById, starsById, saved, { kind: "all" }, null, "favorite").map((e) => e.id),
    ).toEqual(["e1", "e2", "e3", "e4"]);
    expect(
      filterEntries(entries, votesById, starsById, saved, { kind: "unvoted" }, null, "favorite").map((e) => e.id),
    ).toEqual(["e3", "e4"]);
    expect(
      filterEntries(entries, votesById, starsById, saved, { kind: "voted" }, null, "favorite").map((e) => e.id),
    ).toEqual(["e1", "e2"]);
    expect(
      filterEntries(entries, votesById, starsById, saved, { kind: "favorite" }, null, "favorite").map((e) => e.id),
    ).toEqual(["e2"]);
    expect(
      filterEntries(entries, votesById, starsById, saved, { kind: "saved" }, null, "none").map((e) => e.id),
    ).toEqual(["e3", "e4"]);
    expect(
      filterEntries(entries, votesById, starsById, saved, { kind: "stars", min: 4 }, null, "favorite").map((e) => e.id),
    ).toEqual(["e1", "e3"]);
    expect(
      filterEntries(entries, votesById, starsById, saved, { kind: "unstarred" }, null, "favorite").map((e) => e.id),
    ).toEqual(["e4"]);
    expect(
      filterEntries(entries, votesById, starsById, saved, { kind: "all" }, 2, "favorite").map((e) => e.id),
    ).toEqual(["e1", "e3"]);
    expect(
      filterEntries(entries, votesById, starsById, saved, { kind: "unvoted" }, 2, "favorite").map((e) => e.id),
    ).toEqual(["e3"]);
  });

  test("filterKey and parseFilterKey round-trip valid values", () => {
    expect(parseFilterKey(filterKey({ kind: "stars", min: 4 }))).toEqual({ kind: "stars", min: 4 });
    expect(parseFilterKey(filterKey({ kind: "unstarred" }))).toEqual({ kind: "unstarred" });
    expect(parseFilterKey(filterKey({ kind: "saved" }))).toEqual({ kind: "saved" });
    expect(parseFilterKey("stars:9")).toEqual({ kind: "all" });
    expect(parseFilterKey("unknown")).toEqual({ kind: "all" });
  });

  test("clampIndex stays in range even when filtered list shrinks", () => {
    expect(clampIndex(4, 2)).toBe(1);
    expect(clampIndex(-1, 2)).toBe(0);
    expect(clampIndex(3, 0)).toBe(0);
  });

  test("stepStar adjusts 1-5 culling stars and clears below 1", () => {
    expect(stepStar(null, 1)).toBe(1);
    expect(stepStar(null, -1)).toBeNull();
    expect(stepStar(1, -1)).toBeNull();
    expect(stepStar(5, 1)).toBe(5);
    expect(stepStar(3, 1)).toBe(4);
  });

  test("sortedShortlist and moveInOrder manage ranked order", () => {
    const rankedVotes: BallotVote[] = [
      { entry_id: "e3", rank: 2, note: null },
      { entry_id: "e1", rank: 1, note: null },
      { entry_id: "e4", rank: 3, note: null },
    ];

    const sorted = sortedShortlist(entries, rankedVotes, "ranked");

    expect(sorted.map((item) => item.entry.id)).toEqual(["e1", "e3", "e4"]);
    expect(moveInOrder(["e1", "e3", "e4"], "e3", -1)).toEqual(["e3", "e1", "e4"]);
    expect(moveInOrder(["e1", "e3", "e4"], "e1", -1)).toBeNull();
    expect(moveInOrder(["e1", "e3", "e4"], "e4", 1)).toBeNull();
  });

  test("ballotProgress caps shortlist target at entry count and requires favorite when configured", () => {
    const detail: BallotDetail = {
      ballot: {
        id: "b1",
        round_id: "r1",
        name: "Jury round",
        status: "open",
        voters: "jury",
        target: "photo",
        scope: "all",
        shortlist_size: 10,
        ranking: "favorite",
        topic_id: null,
        topic_name: null,
        topic_position: null,
        class_id: null,
        class_name: null,
        division_id: null,
        division_name: null,
        opened_at: "2026-12-01T10:00:00.000Z",
        closes_at: null,
        closed_at: null,
        competition_id: "c1",
        competition_name: "Höstsalong",
        time_zone: "Europe/Stockholm",
        votes: 2,
        submitted_at: null,
        ineligible_reason: null,
      },
      entries,
      votes,
      stars: [{ entry_id: "e1", stars: 5 }],
    };

    const progress = ballotProgress(detail);

    expect(progress.target).toBe(4);
    expect(progress.voted).toBe(2);
    expect(progress.remaining).toBe(2);
    expect(progress.needsFavorite).toBe(false);
    expect(progress.complete).toBe(false);
    expect(progress.canSubmit).toBe(false);
    expect(progress.favoriteEntry?.number).toBe(2);

    const fullWithoutFavorite = ballotProgress({
      ...detail,
      votes: entries.map((entry) => ({ entry_id: entry.id, rank: null, note: null })),
    });

    expect(fullWithoutFavorite.remaining).toBe(0);
    expect(fullWithoutFavorite.needsFavorite).toBe(true);
    expect(fullWithoutFavorite.canSubmit).toBe(false);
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

  test("contactSheetGrid and entryImageUrl return signed media URLs or null when no photo exists", () => {
    expect(contactSheetGrid(8)).toEqual({ columns: 4, rows: 2 });
    expect(contactSheetGrid(24)).toEqual({ columns: 6, rows: 4 });

    const seriesEntry: BallotDetail["entries"][number] = {
      id: "series-1",
      number: 7,
      photos: [
        {
          submission_id: "p1",
          topic_name: "Light & Air",
          topic_position: 1,
          thumb_url: "https://media.test/thumb/p1",
          view_url: "https://media.test/view/p1",
        },
        {
          submission_id: "p2",
          topic_name: "Shadows",
          topic_position: 2,
          thumb_url: "https://media.test/thumb/p2",
          view_url: "https://media.test/view/p2",
        },
      ],
    };

    expect(entryImageUrl(seriesEntry, "full")).toBe("https://media.test/view/p1");
    expect(entryImageUrl(seriesEntry, "thumb")).toBe("https://media.test/thumb/p1");

    const emptyEntry: BallotDetail["entries"][number] = {
      id: "empty-1",
      number: 8,
      photos: [{ submission_id: "p3", topic_name: "Shadows", topic_position: 2, thumb_url: null, view_url: null }],
    };

    expect(entryImageUrl(emptyEntry, "full")).toBeNull();
    expect(entryImageUrl(emptyEntry, "thumb")).toBeNull();
  });
});
