import { expect, test } from "bun:test";
import { buildJudgingPresets } from "./presets.logic.ts";

const singleTopic = [{ id: "t1", name: "Golden Hour", position: 1 }];

const multiTopics = [
  { id: "t1", name: "Light", position: 1 },
  { id: "t2", name: "Shadow", position: 2 },
];

const classes = [
  { id: "c1", name: "8 hours" },
  { id: "c2", name: "24 hours" },
];

test("recommends peer voting for a single-topic event without classes", () => {
  const presets = buildJudgingPresets({ topics: singleTopic, classes: [], rounds: [] });

  expect(presets[0]).toMatchObject({
    id: "peer-vote",
    recommended: true,
    topicCount: 1,
    seriesCount: 0,
  });
  expect(presets[0]!.rounds).toEqual([
    {
      name: "Participant vote",
      target: "photo",
      voters: "participants",
      rules: { method: "pick", max_votes: 1, favorite: false },
      topic_id: "t1",
    },
  ]);
});

test("recommends marathon jury for multi-topic events with topic shortlists and per-class series rounds", () => {
  const presets = buildJudgingPresets({ topics: multiTopics, classes, rounds: [] });

  expect(presets[0]).toMatchObject({
    id: "marathon-jury",
    recommended: true,
    topicCount: 2,
    seriesCount: 2,
    skippedCount: 0,
  });
  expect(presets[0]!.rounds.map((r) => [r.name, r.target, r.topic_id ?? null, r.class_id ?? null])).toEqual([
    ["1. Light", "photo", "t1", null],
    ["2. Shadow", "photo", "t2", null],
    ["8 hours series", "series", null, "c1"],
    ["24 hours series", "series", null, "c2"],
  ]);
});

test("skips rounds that already exist for the same target, voters, topic, and class", () => {
  const presets = buildJudgingPresets({
    topics: multiTopics,
    classes,
    rounds: [
      { target: "photo", voters: "jury", topic_id: "t1", class_id: null, source_round_id: null },
      { target: "series", voters: "jury", topic_id: null, class_id: "c1", source_round_id: null },
    ],
  });

  const marathon = presets.find((p) => p.id === "marathon-jury")!;

  expect(marathon.skippedCount).toBe(2);
  expect(marathon.rounds.map((r) => r.name)).toEqual(["2. Shadow", "24 hours series"]);
});
