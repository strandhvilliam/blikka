import { describe, expect, test } from "bun:test";
import type { Ballot, BallotDetail } from "@/api/ballots.ts";
import { ballotReceipt, nextOpenBallot } from "./BallotFinished.logic.ts";

const now = new Date("2026-12-02T12:00:00.000Z");

const baseBallot: Ballot = {
  id: "b1",
  round_id: "r1",
  round_name: "I rörelse",
  target: "photo",
  rules: { method: "pick", max_votes: 1, favorite: false },
  topic_id: null,
  topic_name: null,
  topic_position: null,
  class_id: null,
  class_name: null,
  division_id: null,
  division_name: null,
  juror_note: null,
  opens_at: "2026-12-01T10:00:00.000Z",
  closes_at: "2026-12-03T10:00:00.000Z",
  competition_id: "c1",
  competition_name: "Fotodagen",
  time_zone: "Europe/Stockholm",
  votes: 1,
  submitted_at: "2026-12-02T11:30:00.000Z",
};

const entries: BallotDetail["entries"] = [
  { id: "e1", number: 1, photos: [{ submission_id: "s1", topic_name: "I rörelse", topic_position: 1 }] },
  { id: "e2", number: 5, photos: [{ submission_id: "s2", topic_name: "I rörelse", topic_position: 1 }] },
  { id: "e3", number: 9, photos: [{ submission_id: "s3", topic_name: "I rörelse", topic_position: 1 }] },
  { id: "e4", number: 12, photos: [{ submission_id: "s4", topic_name: "I rörelse", topic_position: 1 }] },
  { id: "e5", number: 15, photos: [{ submission_id: "s5", topic_name: "I rörelse", topic_position: 1 }] },
];

describe("BallotFinished.logic", () => {
  test("ballotReceipt resolves the chosen entry for single-pick rounds", () => {
    const receipt = ballotReceipt({
      ballot: baseBallot,
      entries,
      votes: [{ entry_id: "e2", value: 1, favorite: false, note: null }],
    });

    expect(receipt).toEqual({
      kind: "single",
      chosen: entries[1]!,
    });
  });

  test("ballotReceipt puts favorite first and sorts remaining picks by entry number", () => {
    const receipt = ballotReceipt({
      ballot: { ...baseBallot, rules: { method: "pick", max_votes: 5, favorite: true } },
      entries,
      votes: [
        { entry_id: "e4", value: 1, favorite: false, note: null },
        { entry_id: "e3", value: 1, favorite: true, note: null },
        { entry_id: "e1", value: 1, favorite: false, note: null },
      ],
    });

    if (receipt.kind !== "multi") {
      throw new Error(`expected multi receipt, got ${receipt.kind}`);
    }

    expect(receipt.picked.map((item) => item.entry.number)).toEqual([9, 1, 12]);
    expect(receipt.favoriteEntry?.number).toBe(9);
    expect(receipt.voted).toBe(3);
    expect(receipt.maxVotes).toBe(5);
  });

  test("ballotReceipt computes average, favorite, and top 4 highest-rated entries for rating rounds", () => {
    const receipt = ballotReceipt({
      ballot: { ...baseBallot, rules: { method: "rating", scale: 5, favorite: true } },
      entries,
      votes: [
        { entry_id: "e1", value: 3, favorite: false, note: null },
        { entry_id: "e2", value: 5, favorite: false, note: null },
        { entry_id: "e3", value: 4, favorite: false, note: null },
        { entry_id: "e4", value: 5, favorite: true, note: null },
        { entry_id: "e5", value: 2, favorite: false, note: null },
      ],
    });

    if (receipt.kind !== "rating") {
      throw new Error(`expected rating receipt, got ${receipt.kind}`);
    }

    expect(receipt.average).toBe(3.8);
    expect(receipt.voted).toBe(5);
    expect(receipt.total).toBe(5);
    expect(receipt.favoriteEntry?.number).toBe(12);
    expect(receipt.topEntries.map((item) => [item.entry.number, item.value, item.favorite])).toEqual([
      [12, 5, true],
      [5, 5, false],
      [9, 4, false],
      [1, 3, false],
    ]);
  });

  test("nextOpenBallot picks the next open unsubmitted round in order and wraps around", () => {
    const b1: Ballot = { ...baseBallot, id: "b1", round_name: "Round 1", submitted_at: null };
    const b2: Ballot = { ...baseBallot, id: "b2", round_name: "Round 2", submitted_at: "2026-12-02T11:30:00.000Z" };
    const b3: Ballot = { ...baseBallot, id: "b3", round_name: "Round 3", submitted_at: null };

    const closed: Ballot = {
      ...baseBallot,
      id: "b4",
      round_name: "Closed",
      closes_at: "2026-12-02T10:00:00.000Z",
      submitted_at: null,
    };

    expect(nextOpenBallot([b1, b2, b3, closed], "b2", now)?.id).toBe("b3");
    expect(nextOpenBallot([b1, b2, closed], "b2", now)?.id).toBe("b1");
    expect(nextOpenBallot([b2, closed], "b2", now)).toBeNull();
  });
});
