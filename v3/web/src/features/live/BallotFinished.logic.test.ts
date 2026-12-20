import { describe, expect, test } from "bun:test";
import type { Ballot, BallotDetail } from "@/api/ballots.ts";
import { ballotReceipt, nextOpenBallot } from "./BallotFinished.logic.ts";

const now = new Date("2026-12-02T12:00:00.000Z");

const baseBallot: Ballot = {
  id: "b1",
  round_id: "r1",
  name: "1. I rörelse",
  status: "open",
  voters: "jury",
  target: "photo",
  scope: "topic",
  shortlist_size: 1,
  ranking: "none",
  topic_id: "t1",
  topic_name: "I rörelse",
  topic_position: 1,
  class_id: null,
  class_name: null,
  division_id: null,
  division_name: null,
  opened_at: "2026-12-01T10:00:00.000Z",
  closes_at: "2026-12-03T10:00:00.000Z",
  closed_at: null,
  competition_id: "c1",
  competition_name: "Fotodagen",
  time_zone: "Europe/Stockholm",
  votes: 1,
  submitted_at: "2026-12-02T11:30:00.000Z",
  ineligible_reason: null,
};

const entries: BallotDetail["entries"] = [
  {
    id: "e1",
    number: 1,
    photos: [{ submission_id: "s1", topic_name: "I rörelse", topic_position: 1, thumb_url: null, view_url: null }],
  },
  {
    id: "e2",
    number: 5,
    photos: [{ submission_id: "s2", topic_name: "I rörelse", topic_position: 1, thumb_url: null, view_url: null }],
  },
  {
    id: "e3",
    number: 9,
    photos: [{ submission_id: "s3", topic_name: "I rörelse", topic_position: 1, thumb_url: null, view_url: null }],
  },
  {
    id: "e4",
    number: 12,
    photos: [{ submission_id: "s4", topic_name: "I rörelse", topic_position: 1, thumb_url: null, view_url: null }],
  },
  {
    id: "e5",
    number: 15,
    photos: [{ submission_id: "s5", topic_name: "I rörelse", topic_position: 1, thumb_url: null, view_url: null }],
  },
];

describe("BallotFinished.logic", () => {
  test("ballotReceipt resolves the chosen entry for single-pick rounds", () => {
    const receipt = ballotReceipt({
      ballot: baseBallot,
      entries,
      votes: [{ entry_id: "e2", rank: null, note: null }],
      stars: [],
    });

    expect(receipt).toEqual({
      kind: "single",
      chosen: entries[1]!,
    });
  });

  test("ballotReceipt puts favorite first and sorts remaining picks by entry number", () => {
    const receipt = ballotReceipt({
      ballot: { ...baseBallot, shortlist_size: 5, ranking: "favorite" },
      entries,
      votes: [
        { entry_id: "e4", rank: null, note: null },
        { entry_id: "e3", rank: 1, note: null },
        { entry_id: "e1", rank: null, note: null },
      ],
      stars: [],
    });

    if (receipt.kind !== "multi") {
      throw new Error(`expected multi receipt, got ${receipt.kind}`);
    }

    expect(receipt.ranking).toBe("favorite");
    expect(receipt.picked.map((item) => item.entry.number)).toEqual([9, 1, 12]);
    expect(receipt.topEntry?.number).toBe(9);
    expect(receipt.voted).toBe(3);
    expect(receipt.target).toBe(5);
  });

  test("ballotReceipt preserves ranked shortlist order", () => {
    const receipt = ballotReceipt({
      ballot: { ...baseBallot, shortlist_size: 3, ranking: "ranked" },
      entries,
      votes: [
        { entry_id: "e4", rank: 2, note: null },
        { entry_id: "e2", rank: 1, note: null },
        { entry_id: "e1", rank: 3, note: null },
      ],
      stars: [],
    });

    if (receipt.kind !== "multi") {
      throw new Error(`expected multi receipt, got ${receipt.kind}`);
    }

    expect(receipt.ranking).toBe("ranked");
    expect(receipt.picked.map((item) => [item.rank, item.entry.number])).toEqual([
      [1, 5],
      [2, 12],
      [3, 1],
    ]);
    expect(receipt.topEntry?.number).toBe(5);
  });

  test("nextOpenBallot picks the next open unsubmitted round in order and wraps around", () => {
    const b1: Ballot = { ...baseBallot, id: "b1", submitted_at: null };
    const b2: Ballot = { ...baseBallot, id: "b2", submitted_at: "2026-12-02T11:30:00.000Z" };
    const b3: Ballot = { ...baseBallot, id: "b3", submitted_at: null };

    const closed: Ballot = {
      ...baseBallot,
      id: "b4",
      closes_at: "2026-12-02T10:00:00.000Z",
      submitted_at: null,
    };

    expect(nextOpenBallot([b1, b2, b3, closed], "b2", now)?.id).toBe("b3");
    expect(nextOpenBallot([b1, b2, closed], "b2", now)?.id).toBe("b1");
    expect(nextOpenBallot([b2, closed], "b2", now)).toBeNull();
  });
});
