import { expect, test } from "bun:test";
import type { Result, Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import {
  filterResultsByJuror,
  jurorInitials,
  pickActivePeerRound,
  progressFilledBuckets,
  resolveJudgingWorkspace,
  resultRanks,
  roundSummaryText,
  shortlistConfigFromStyle,
  suggestRoundName,
  toggleResultSelection,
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
      sponsor_id: null,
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
      sponsor_id: null,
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
    thumb_url: "https://media.test/thumb/s1",
    view_url: "https://media.test/view/s1",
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

test("jurorInitials extracts two initials from full names or prefixes single names", () => {
  expect(jurorInitials("Adam Lind")).toBe("AL");
  expect(jurorInitials("Samira Anna Månsson")).toBe("SM");
  expect(jurorInitials("Klara")).toBe("KL");
  expect(jurorInitials("  ")).toBe("?");
});

const makeTopic = (id: string, position: number, name: string): Topic => ({
  id,
  competition_id: "comp_1",
  sponsor_id: null,
  position,
  name,
  opens_at: null,
  closes_at: null,
  submissions: 0,
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
});

const makeRound = (overrides: Partial<Round> & Pick<Round, "id" | "name" | "voters" | "status">): Round => ({
  competition_id: "comp_1",
  position: 1,
  target: "photo",
  scope: "all",
  topic_id: null,
  class_id: null,
  division_id: null,
  source_round_id: null,
  shortlist_size: 1,
  ranking: "none",
  opened_at: overrides.status === "draft" ? null : "2026-06-01T10:00:00Z",
  closes_at: null,
  closed_at: overrides.status === "closed" ? "2026-06-01T11:00:00Z" : null,
  entries: 12,
  eligible_voters: 20,
  voted: 0,
  jurors: [],
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
  ...overrides,
});

test("resolveJudgingWorkspace separates peer-setup, peer-round, and ledger modes cleanly", () => {
  const now = new Date("2026-06-01T10:30:00Z");
  const topic1 = makeTopic("t1", 1, "Golden Hour");
  const topic2 = makeTopic("t2", 2, "Reflections");
  const mainClosed = makeRound({ id: "r1", name: "Participant vote", voters: "participants", status: "closed" });
  const tiebreakerOpen = makeRound({ id: "r2", name: "Tiebreaker 1", voters: "participants", status: "open" });

  const juryRound = makeRound({
    id: "r3",
    name: "1. Golden Hour",
    voters: "jury",
    status: "draft",
    scope: "topic",
    topic_id: "t1",
  });

  expect(
    resolveJudgingWorkspace({
      topics: [topic1],
      classesCount: 0,
      jurorsCount: 0,
      rounds: [],
      selectedRoundId: null,
      now,
    }),
  ).toEqual({ mode: "peer-setup" });

  expect(
    resolveJudgingWorkspace({
      topics: [topic1],
      classesCount: 0,
      jurorsCount: 0,
      rounds: [mainClosed, tiebreakerOpen],
      selectedRoundId: null,
      now,
    }),
  ).toEqual({
    mode: "peer-round",
    activeRound: tiebreakerOpen,
    rounds: [mainClosed, tiebreakerOpen],
  });

  expect(
    resolveJudgingWorkspace({
      topics: [topic1],
      classesCount: 0,
      jurorsCount: 0,
      rounds: [mainClosed, tiebreakerOpen],
      selectedRoundId: "r1",
      now,
    }),
  ).toEqual({
    mode: "peer-round",
    activeRound: mainClosed,
    rounds: [mainClosed, tiebreakerOpen],
  });

  expect(
    resolveJudgingWorkspace({
      topics: [topic1],
      classesCount: 0,
      jurorsCount: 1,
      rounds: [mainClosed],
      selectedRoundId: null,
      now,
    }),
  ).toEqual({ mode: "ledger", uncoveredTopics: [topic1] });

  expect(
    resolveJudgingWorkspace({
      topics: [topic1],
      classesCount: 0,
      jurorsCount: 0,
      rounds: [juryRound],
      selectedRoundId: null,
      now,
    }),
  ).toEqual({ mode: "ledger", uncoveredTopics: [] });

  expect(
    resolveJudgingWorkspace({
      topics: [topic1, topic2],
      classesCount: 0,
      jurorsCount: 0,
      rounds: [mainClosed],
      selectedRoundId: null,
      now,
    }),
  ).toEqual({ mode: "ledger", uncoveredTopics: [topic1, topic2] });

  expect(
    resolveJudgingWorkspace({
      topics: [topic1],
      classesCount: 1,
      jurorsCount: 0,
      rounds: [],
      selectedRoundId: null,
      now,
    }),
  ).toEqual({ mode: "ledger", uncoveredTopics: [topic1] });
});

test("pickActivePeerRound prefers explicit selection, then open, then draft, then latest closed", () => {
  const now = new Date("2026-06-01T10:30:00Z");
  const closedA = makeRound({ id: "r1", name: "Main", voters: "participants", status: "closed" });
  const closedB = makeRound({ id: "r2", name: "Tiebreaker 1", voters: "participants", status: "closed" });
  const draft = makeRound({ id: "r3", name: "Tiebreaker 2", voters: "participants", status: "draft" });
  const open = makeRound({ id: "r4", name: "Tiebreaker 3", voters: "participants", status: "open" });

  expect(pickActivePeerRound([], null, now)).toBeNull();
  expect(pickActivePeerRound([closedA, closedB], null, now)?.id).toBe("r2");
  expect(pickActivePeerRound([closedA, draft, closedB], null, now)?.id).toBe("r3");
  expect(pickActivePeerRound([closedA, draft, open], null, now)?.id).toBe("r4");
  expect(pickActivePeerRound([closedA, draft, open], "r1", now)?.id).toBe("r1");
  expect(pickActivePeerRound([closedA, open], "missing", now)?.id).toBe("r4");
});

test("resultRanks ties positive vote counts and keeps sequential order for zero-vote rows", () => {
  expect(
    resultRanks(
      [
        { picks: 5, top_picks: 2 },
        { picks: 5, top_picks: 2 },
        { picks: 4, top_picks: 0 },
        { picks: 0, top_picks: 0 },
        { picks: 0, top_picks: 0 },
      ],
      false,
    ),
  ).toEqual([1, 1, 3, 4, 5]);

  expect(
    resultRanks(
      [
        { picks: 5, top_picks: 2 },
        { picks: 5, top_picks: 1 },
      ],
      true,
    ),
  ).toEqual([1, 2]);
});

test("toggleResultSelection supports single toggles and shift-click ranges in either direction", () => {
  const orderedIds = ["e1", "e2", "e3", "e4", "e5"];

  const first = toggleResultSelection({
    orderedIds,
    selectedIds: [],
    lastSelectedId: null,
    targetId: "e2",
    shift: false,
  });

  expect(first).toEqual({ selectedIds: ["e2"], lastSelectedId: "e2" });

  const forwardRange = toggleResultSelection({
    orderedIds,
    selectedIds: first.selectedIds,
    lastSelectedId: first.lastSelectedId,
    targetId: "e5",
    shift: true,
  });

  expect(forwardRange).toEqual({ selectedIds: ["e2", "e3", "e4", "e5"], lastSelectedId: "e5" });

  const reverseDeselect = toggleResultSelection({
    orderedIds,
    selectedIds: forwardRange.selectedIds,
    lastSelectedId: forwardRange.lastSelectedId,
    targetId: "e3",
    shift: true,
  });

  expect(reverseDeselect).toEqual({ selectedIds: ["e2"], lastSelectedId: "e3" });
});

test("roundSummaryText writes plain-English summaries without dot separators", () => {
  const names = {
    topics: [{ id: "t1", name: "Golden Hour", position: 1 }],
    classes: [{ id: "c1", name: "Youth" }],
    divisions: [{ id: "d1", name: "Digital" }],
  };

  expect(
    roundSummaryText(
      makeRound({
        id: "r1",
        name: "Main",
        voters: "participants",
        status: "open",
        scope: "all",
        entries: 22,
        shortlist_size: 3,
        ranking: "none",
      }),
      names,
    ),
  ).toBe("Pick 3 from all 22 photos");

  expect(
    roundSummaryText(
      makeRound({
        id: "r2",
        name: "Topic",
        voters: "jury",
        status: "open",
        scope: "topic",
        topic_id: "t1",
        entries: 14,
        shortlist_size: 5,
        ranking: "ranked",
      }),
      names,
    ),
  ).toBe("Rank top 5 from 14 photos in Golden Hour");

  expect(
    roundSummaryText(
      makeRound({
        id: "r3",
        name: "Tiebreaker",
        voters: "participants",
        status: "open",
        scope: "custom",
        entries: 4,
        shortlist_size: 1,
        ranking: "none",
        division_id: "d1",
      }),
      names,
    ),
  ).toBe("Pick 1 from 4 selected photos (Digital)");
});
