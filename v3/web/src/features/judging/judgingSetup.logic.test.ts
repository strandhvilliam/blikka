import { expect, test } from "bun:test";
import {
  buildJuryRounds,
  buildPeerRound,
  defaultJudgingChoice,
  describeJuryMethod,
  totalSubmissions,
} from "./judgingSetup.logic.ts";

const singleTopic = [{ id: "t1", submissions: 12 }];

const multiTopics = [
  { id: "t1", submissions: 8 },
  { id: "t2", submissions: 6 },
];

const classes = [{ id: "c1" }, { id: "c2" }];

test("defaults to peer voting for a single-topic event without classes and jury for marathons", () => {
  expect(defaultJudgingChoice({ topics: singleTopic, classes: [] })).toBe("peer");
  expect(defaultJudgingChoice({ topics: multiTopics, classes: [] })).toBe("jury");
  expect(defaultJudgingChoice({ topics: singleTopic, classes })).toBe("jury");
  expect(totalSubmissions(multiTopics)).toBe(14);
});

test("builds a single peer voting round with optional per-topic split", () => {
  expect(buildPeerRound({ topics: singleTopic, perTopic: true, maxVotes: 1 })).toEqual({
    name: "Participant vote",
    target: "photo",
    split_by: "none",
    voters: "participants",
    rules: { method: "pick", max_votes: 1, favorite: false },
  });

  expect(buildPeerRound({ topics: multiTopics, perTopic: true, maxVotes: 3 })).toEqual({
    name: "Participant vote",
    target: "photo",
    split_by: "topic",
    voters: "participants",
    rules: { method: "pick", max_votes: 3, favorite: false },
  });
});

test("builds jury rounds matching checked categories and chosen scoring methods", () => {
  const marathon = buildJuryRounds({
    topics: multiTopics,
    classes,
    includePhotos: true,
    photoMethod: "shortlist",
    includeSeries: true,
    seriesMethod: "stars5",
  });

  expect(marathon).toEqual([
    {
      name: "Topic jury",
      target: "photo",
      split_by: "topic",
      voters: "jury",
      rules: { method: "pick", max_votes: 10, favorite: true },
    },
    {
      name: "Series jury",
      target: "series",
      split_by: "class",
      voters: "jury",
      rules: { method: "rating", scale: 5, favorite: true },
    },
  ]);

  const photosOnly = buildJuryRounds({
    topics: multiTopics,
    classes,
    includePhotos: true,
    photoMethod: "stars10",
    includeSeries: false,
    seriesMethod: "shortlist",
  });

  expect(photosOnly).toEqual([
    {
      name: "Topic jury",
      target: "photo",
      split_by: "topic",
      voters: "jury",
      rules: { method: "rating", scale: 10, favorite: true },
    },
  ]);
});

test("describes each jury scoring method in plain language for its target and scope", () => {
  expect(describeJuryMethod({ method: "shortlist", target: "photo", scope: "topic" })).toBe(
    "Jurors pick up to 10 photos per topic and can mark 1 favorite. Favorites rank first, then total picks.",
  );
  expect(describeJuryMethod({ method: "stars5", target: "photo", scope: "all" })).toBe(
    "Jurors rate each photo 1 to 5 stars and can mark 1 favorite. Highest average score wins.",
  );
  expect(describeJuryMethod({ method: "stars10", target: "series", scope: "class" })).toBe(
    "Jurors rate each series 1 to 10 and can mark 1 favorite per class. Highest average score wins.",
  );
});
