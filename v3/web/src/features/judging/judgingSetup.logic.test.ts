import { expect, test } from "bun:test";
import {
  buildJuryRounds,
  buildPeerRound,
  defaultJudgingChoice,
  describeJuryShortlist,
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
  expect(buildPeerRound({ topics: singleTopic, perTopic: true, shortlistSize: 1 })).toEqual({
    target: "photo",
    split_by: "none",
    voters: "participants",
    shortlist_size: 1,
    ranking: "none",
  });

  expect(buildPeerRound({ topics: multiTopics, perTopic: true, shortlistSize: 3 })).toEqual({
    target: "photo",
    split_by: "topic",
    voters: "participants",
    shortlist_size: 3,
    ranking: "none",
  });
});

test("builds jury rounds matching checked categories, shortlist sizes, and ordering", () => {
  const marathon = buildJuryRounds({
    topics: multiTopics,
    classes,
    includePhotos: true,
    photoSize: 10,
    photoOrder: "favorite",
    includeSeries: true,
    seriesSize: 5,
    seriesOrder: "ranked",
  });

  expect(marathon).toEqual([
    {
      target: "photo",
      split_by: "topic",
      voters: "jury",
      shortlist_size: 10,
      ranking: "favorite",
    },
    {
      target: "series",
      split_by: "class",
      voters: "jury",
      shortlist_size: 5,
      ranking: "ranked",
    },
  ]);

  const singleWinner = buildJuryRounds({
    topics: multiTopics,
    classes,
    includePhotos: true,
    photoSize: 1,
    photoOrder: "ranked",
    includeSeries: false,
    seriesSize: 10,
    seriesOrder: "favorite",
  });

  expect(singleWinner).toEqual([
    {
      target: "photo",
      split_by: "topic",
      voters: "jury",
      shortlist_size: 1,
      ranking: "none",
    },
  ]);
});

test("describes jury shortlists in plain language for target and scope", () => {
  expect(describeJuryShortlist({ size: 10, order: "favorite", target: "photo", scope: "topic" })).toBe(
    "Jurors pick 10 photos per topic and mark 1 favorite.",
  );
  expect(describeJuryShortlist({ size: 10, order: "ranked", target: "series", scope: "class" })).toBe(
    "Jurors pick 10 series per class ranked from #1 (winner) to #10.",
  );
  expect(describeJuryShortlist({ size: 1, order: "favorite", target: "photo", scope: "all" })).toBe(
    "Jurors pick 1 winning photo.",
  );
});
