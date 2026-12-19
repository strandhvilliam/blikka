import { expect, test } from "bun:test";
import { ballotSliceLabel, describeRules, poolLabel, roundState, tiedForFirst } from "./rounds.ts";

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

test("rules read as what a voter does", () => {
  expect(describeRules({ method: "rating", scale: 10, favorite: false })).toBe("Rate 1 to 10");
  expect(describeRules({ method: "rating", scale: 5, favorite: true })).toBe("Rate 1 to 5, mark a favorite");
  expect(describeRules({ method: "pick", max_votes: 1, favorite: false })).toBe("Pick 1");
  expect(describeRules({ method: "pick", max_votes: 5, favorite: true })).toBe("Pick up to 5, mark a favorite");
});

const names = {
  topics: [{ id: "t2", name: "Shadow", position: 2 }],
  classes: [{ id: "c1", name: "Youth" }],
  divisions: [{ id: "d1", name: "Phone" }],
  rounds: [{ id: "r1", name: "Peer vote" }],
};

const pool = { topic_id: null, class_id: null, division_id: null, source_round_id: null };

test("the pool names its split, topic, class and division, or the round it came from", () => {
  expect(poolLabel(pool, names)).toBe("All topics");
  expect(poolLabel({ ...pool, split_by: "topic" }, names)).toBe("Per topic");
  expect(poolLabel({ ...pool, topic_id: "t2" }, names)).toBe("2. Shadow");
  expect(poolLabel({ ...pool, class_id: "c1", division_id: "d1" }, names)).toBe("All topics · Youth · Phone");
  expect(poolLabel({ ...pool, topic_id: "gone", division_id: "gone" }, names)).toBe(
    "A deleted topic · A deleted division",
  );
  expect(poolLabel({ ...pool, source_round_id: "r1" }, names)).toBe("From Peer vote");
  expect(poolLabel({ ...pool, source_round_id: "gone" }, names)).toBe("From an earlier round");
  expect(poolLabel({ ...pool, target: "series" }, names)).toBe("Series · All participants");
  expect(poolLabel({ ...pool, target: "series", split_by: "class" }, names)).toBe("Series · Per class");
  expect(poolLabel({ ...pool, target: "series", class_id: "c1" }, names)).toBe("Series · Youth");
  expect(poolLabel({ ...pool, target: "series", class_id: "c1", division_id: "d1" }, names)).toBe(
    "Series · Youth · Phone",
  );
});

test("ballotSliceLabel prefers topic, class, or division over the round name", () => {
  expect(ballotSliceLabel({ round_name: "Topic jury", topic_name: "Light", topic_position: 1 })).toBe("1. Light");
  expect(ballotSliceLabel({ round_name: "Series jury", class_name: "8 hours" })).toBe("8 hours");
  expect(ballotSliceLabel({ round_name: "Division jury", division_name: "Analog" })).toBe("Analog");
  expect(ballotSliceLabel({ round_name: "Peer vote" })).toBe("Peer vote");
});

test("a tie for first needs two entries at rank 1 with a vote between them", () => {
  const result = (rank: number, votes: number) => ({ rank, votes });

  expect(tiedForFirst([result(1, 3), result(1, 3), result(3, 1)])).toHaveLength(2);
  expect(tiedForFirst([result(1, 3), result(2, 2)])).toEqual([]);
  expect(tiedForFirst([result(1, 0), result(1, 0)])).toEqual([]);
  expect(tiedForFirst([])).toEqual([]);
});
