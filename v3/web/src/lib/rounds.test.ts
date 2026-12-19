import { expect, test } from "bun:test";
import {
  ballotSliceLabel,
  describeShortlist,
  poolLabel,
  roundLabel,
  type RoundLike,
  roundState,
  tiedForTop,
} from "./rounds.ts";

const now = new Date("2026-06-01T12:00:00Z");
const before = "2026-05-01T00:00:00Z";
const after = "2026-07-01T00:00:00Z";

test("a round is a draft until it opens, and closed once its closing time has passed", () => {
  expect(roundState({ opens_at: null, closes_at: null }, now)).toBe("Draft");
  expect(roundState({ opens_at: before, closes_at: null }, now)).toBe("Open");
  expect(roundState({ opens_at: before, closes_at: after }, now)).toBe("Open");
  expect(roundState({ opens_at: before, closes_at: before }, now)).toBe("Closed");
  expect(roundState({ opens_at: before, closes_at: now.toISOString() }, now)).toBe("Closed");
});

test("describeShortlist reads as what a voter does", () => {
  expect(describeShortlist({ shortlist_size: 1, ranking: "none" })).toBe("Pick 1");
  expect(describeShortlist({ shortlist_size: 3, ranking: "none" })).toBe("Pick 3");
  expect(describeShortlist({ shortlist_size: 10, ranking: "favorite" })).toBe("Pick 10, mark 1 favorite");
  expect(describeShortlist({ shortlist_size: 10, ranking: "ranked" })).toBe("Rank 10 (1 to 10)");
});

const names = {
  topics: [{ id: "t2", name: "Shadow", position: 2 }],
  classes: [{ id: "c1", name: "Youth" }],
  divisions: [{ id: "d1", name: "Phone" }],
};

const baseRound: RoundLike = {
  id: "r1",
  target: "photo",
  split_by: "none",
  voters: "jury",
  topic_id: null,
  class_id: null,
  division_id: null,
  source_round_id: null,
};

test("roundLabel derives names from target, voters, split, and follow-up chain", () => {
  expect(roundLabel(baseRound, names)).toBe("Jury");
  expect(roundLabel({ ...baseRound, split_by: "topic" }, names)).toBe("Topic jury");
  expect(roundLabel({ ...baseRound, target: "series", split_by: "class" }, names)).toBe("Series jury");
  expect(roundLabel({ ...baseRound, voters: "participants" }, names)).toBe("Participant vote");

  const r2: RoundLike = { ...baseRound, id: "r2", source_round_id: "r1", topic_id: "t2" };
  const r3: RoundLike = { ...baseRound, id: "r3", source_round_id: "r2", topic_id: "t2" };

  expect(roundLabel(r2, { ...names, rounds: [baseRound, r2, r3] })).toBe("2. Shadow · Round 2");
  expect(roundLabel(r3, { ...names, rounds: [baseRound, r2, r3] })).toBe("2. Shadow · Round 3");
});

test("poolLabel summarizes split and follow-up scope", () => {
  expect(poolLabel(baseRound, names)).toBe("All photos");
  expect(poolLabel({ ...baseRound, split_by: "topic" }, names)).toBe("Per topic");
  expect(poolLabel({ ...baseRound, target: "series" }, names)).toBe("Series · All participants");
  expect(poolLabel({ ...baseRound, target: "series", split_by: "class" }, names)).toBe("Series · Per class");
  expect(poolLabel({ ...baseRound, source_round_id: "r1", topic_id: "t2" }, names)).toBe("Follow-up · 2. Shadow");
});

test("ballotSliceLabel prefers topic, class, or division and appends round depth on follow-up ballots", () => {
  expect(ballotSliceLabel({ topic_name: "Light", topic_position: 1 }, "Jury")).toBe("1. Light");
  expect(ballotSliceLabel({ class_name: "8 hours" }, "Series")).toBe("8 hours");
  expect(ballotSliceLabel({ division_name: "Analog" }, "Jury")).toBe("Analog");
  expect(ballotSliceLabel({}, "Participant vote")).toBe("Participant vote");
  expect(
    ballotSliceLabel({ round_id: "r2", source_round_id: "r1", topic_name: "Light", topic_position: 1 }, "Judging", {
      allBallots: [
        { round_id: "r1", source_round_id: null },
        { round_id: "r2", source_round_id: "r1" },
      ],
      formatRound: (n) => `Runda ${n}`,
    }),
  ).toBe("1. Light · Runda 2");
});

test("tiedForTop finds entries tied for the top spots", () => {
  expect(
    tiedForTop([
      { picks: 2, top_picks: 1 },
      { picks: 1, top_picks: 1 },
      { picks: 3, top_picks: 0 },
    ]),
  ).toHaveLength(2);
  expect(
    tiedForTop([
      { picks: 2, top_picks: 1 },
      { picks: 2, top_picks: 0 },
    ]),
  ).toEqual([]);
  expect(
    tiedForTop([
      { picks: 3, top_picks: 0 },
      { picks: 3, top_picks: 0 },
      { picks: 1, top_picks: 0 },
    ]),
  ).toHaveLength(2);
  expect(
    tiedForTop([
      { picks: 0, top_picks: 0 },
      { picks: 0, top_picks: 0 },
    ]),
  ).toEqual([]);
});
