import { expect, test } from "bun:test";
import type { Result } from "@/api/rounds.ts";
import {
  filterResultsByJuror,
  progressFilledBuckets,
  shortlistConfigFromStyle,
  suggestRoundName,
  uncoveredClasses,
  uncoveredTopics,
  votingStyleFromRound,
} from "./judging.logic.ts";

test("votingStyleFromRound and shortlistConfigFromStyle round-trip all four voting styles", () => {
  expect(shortlistConfigFromStyle("pick_one", 5)).toEqual({ shortlist_size: 1, ranking: "none" });
  expect(votingStyleFromRound({ shortlist_size: 1, ranking: "none" })).toBe("pick_one");

  expect(shortlistConfigFromStyle("rank_top", 3)).toEqual({ shortlist_size: 3, ranking: "ranked" });
  expect(votingStyleFromRound({ shortlist_size: 3, ranking: "ranked" })).toBe("rank_top");

  expect(shortlistConfigFromStyle("pick_favorite", 5)).toEqual({ shortlist_size: 5, ranking: "favorite" });
  expect(votingStyleFromRound({ shortlist_size: 5, ranking: "favorite" })).toBe("pick_favorite");

  expect(shortlistConfigFromStyle("pick_many", 4)).toEqual({ shortlist_size: 4, ranking: "none" });
  expect(votingStyleFromRound({ shortlist_size: 4, ranking: "none" })).toBe("pick_many");
});

test("suggestRoundName produces clear labels for topics, classes, peer votes, and tiebreakers", () => {
  const topics = [{ id: "t1", name: "Shadows", position: 1 }];
  const classes = [{ id: "c1", name: "24h" }];

  expect(suggestRoundName({ voters: "jury", scope: "topic", topicId: "t1", classId: null, topics, classes })).toBe(
    "1. Shadows",
  );

  expect(suggestRoundName({ voters: "jury", scope: "class", topicId: null, classId: "c1", topics, classes })).toBe(
    "24h series",
  );

  expect(
    suggestRoundName({ voters: "participants", scope: "all", topicId: null, classId: null, topics, classes }),
  ).toBe("Participant vote");

  expect(
    suggestRoundName({
      voters: "participants",
      scope: "custom",
      topicId: null,
      classId: null,
      topics,
      classes,
      isTiebreaker: true,
    }),
  ).toBe("Tiebreaker");
});

test("uncoveredTopics and uncoveredClasses exclude ones already covered by jury rounds", () => {
  const topics = [
    {
      id: "t1",
      competition_id: "c",
      name: "Shadows",
      position: 1,
      opens_at: null,
      closes_at: null,
      submissions: 0,
      created_at: "",
      updated_at: "",
    },
    {
      id: "t2",
      competition_id: "c",
      name: "Motion",
      position: 2,
      opens_at: null,
      closes_at: null,
      submissions: 0,
      created_at: "",
      updated_at: "",
    },
  ];

  const classes = [
    {
      id: "cl1",
      competition_id: "c",
      name: "Full",
      description: "",
      first_position: 1,
      topic_count: 2,
      participants: 0,
      created_at: "",
      updated_at: "",
    },
    {
      id: "cl2",
      competition_id: "c",
      name: "Half",
      description: "",
      first_position: 1,
      topic_count: 1,
      participants: 0,
      created_at: "",
      updated_at: "",
    },
  ];

  const rounds = [
    { voters: "jury" as const, scope: "topic" as const, topic_id: "t1", class_id: null },
    { voters: "jury" as const, scope: "class" as const, topic_id: null, class_id: "cl2" },
  ];

  expect(uncoveredTopics(topics, rounds).map((t) => t.id)).toEqual(["t2"]);
  expect(uncoveredClasses(classes, rounds).map((c) => c.id)).toEqual(["cl1"]);
});

test("filterResultsByJuror isolates a single judge and orders by their rank", () => {
  const base: Result = {
    entry_id: "e1",
    number: 1,
    participant_id: "p1",
    participant_first_name: "Mats",
    participant_last_name: "Berg",
    participant_reference: 1,
    submission_id: "s1",
    topic_id: null,
    topic_name: null,
    topic_position: null,
    class_id: null,
    division_id: null,
    photo_count: 1,
    picks: 2,
    top_picks: 1,
    juror_votes: [
      { juror_id: "j1", juror_name: "Adam", rank: 2, note: null },
      { juror_id: "j2", juror_name: "Sam", rank: 1, note: null },
    ],
  };

  const second: Result = {
    ...base,
    entry_id: "e2",
    number: 2,
    picks: 1,
    top_picks: 1,
    juror_votes: [{ juror_id: "j1", juror_name: "Adam", rank: 1, note: "Best" }],
  };

  const adamOnly = filterResultsByJuror([base, second], "j1");
  expect(adamOnly.map((r) => r.entry_id)).toEqual(["e2", "e1"]);
  expect(adamOnly[0]!.juror_votes).toHaveLength(1);
});

test("progressFilledBuckets respects cap and full completion", () => {
  expect(progressFilledBuckets(0, 10, 20)).toBe(0);
  expect(progressFilledBuckets(1, 50, 20)).toBe(1);
  expect(progressFilledBuckets(25, 50, 20)).toBe(10);
  expect(progressFilledBuckets(50, 50, 20)).toBe(20);
});
