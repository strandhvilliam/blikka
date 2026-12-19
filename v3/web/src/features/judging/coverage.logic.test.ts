import { expect, test } from "bun:test";
import {
  assigneesBySlice,
  formatClosingCountdown,
  formatCompactCountdown,
  formatUncoveredWarning,
  jurorInitials,
  roundCoverage,
} from "./coverage.logic.ts";

const topics = [
  { id: "t1", name: "Light", position: 1 },
  { id: "t2", name: "Shadow", position: 2 },
  { id: "t3", name: "Motion", position: 3 },
];

const classes = [
  { id: "c1", name: "8 hours" },
  { id: "c2", name: "24 hours" },
];

const ballot = (overrides: {
  round_id: string;
  topic_id?: string | null;
  class_id?: string | null;
  division_id?: string | null;
  submitted_at?: string | null;
}) => ({
  id: "b1",
  round_id: overrides.round_id,
  target: "photo" as const,
  ranking: "favorite" as const,
  topic_id: overrides.topic_id ?? null,
  class_id: overrides.class_id ?? null,
  division_id: overrides.division_id ?? null,
  votes: 0,
  submitted_at: overrides.submitted_at ?? null,
  created_at: "2026-12-01T00:00:00Z",
});

test("reports missing topic coverage and juror completion on a split topic round", () => {
  const coverage = roundCoverage({
    round: {
      id: "r1",
      target: "photo",
      split_by: "topic",
      voters: "jury",
      topic_id: null,
      class_id: null,
      division_id: null,
      source_round_id: null,
    },
    jurors: [
      {
        id: "j1",
        ballots: [
          ballot({ round_id: "r1", topic_id: "t1", submitted_at: "2026-12-01T12:00:00Z" }),
          ballot({ round_id: "r1", topic_id: "t2" }),
        ],
      },
    ],
    topics,
    classes,
    divisions: [],
  });

  expect(coverage).toMatchObject({
    totalSlices: 3,
    coveredSlices: 2,
    uncoveredLabels: ["3. Motion"],
    assignedJurorCount: 1,
    totalBallots: 2,
    finishedBallots: 1,
  });

  expect(coverage.slices).toEqual([
    { id: "t1", assignmentKey: "r1:t1::", label: "1. Light", assigned: 1, done: 1, inProgress: 0 },
    { id: "t2", assignmentKey: "r1:t2::", label: "2. Shadow", assigned: 1, done: 0, inProgress: 0 },
    { id: "t3", assignmentKey: "r1:t3::", label: "3. Motion", assigned: 0, done: 0, inProgress: 0 },
  ]);

  expect(formatUncoveredWarning(coverage)).toBe("1 topic has no juror assigned: 3. Motion");
});

test("reports no warning when all class slices are covered", () => {
  const coverage = roundCoverage({
    round: {
      id: "r2",
      target: "series",
      split_by: "class",
      voters: "jury",
      topic_id: null,
      class_id: null,
      division_id: null,
      source_round_id: null,
    },
    jurors: [
      {
        id: "j1",
        ballots: [ballot({ round_id: "r2", class_id: "c1" }), ballot({ round_id: "r2", class_id: "c2" })],
      },
    ],
    topics,
    classes,
    divisions: [],
  });

  expect(coverage.uncoveredLabels).toEqual([]);
  expect(formatUncoveredWarning(coverage)).toBeNull();
});

test("formats remaining time until a round closes", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");

  expect(formatClosingCountdown("2026-12-22T12:00:00Z", now)).toBe("Closes in 3 days");
  expect(formatClosingCountdown("2026-12-19T17:00:00Z", now)).toBe("Closes in 5 hours");
  expect(formatClosingCountdown("2026-12-19T12:25:00Z", now)).toBe("Closes in 25 min");
  expect(formatClosingCountdown("2026-12-19T11:00:00Z", now)).toBeNull();
  expect(formatClosingCountdown(null, now)).toBeNull();

  expect(formatCompactCountdown("2026-12-22T12:00:00Z", now)).toBe("3d left");
  expect(formatCompactCountdown("2026-12-19T17:00:00Z", now)).toBe("5h left");
  expect(formatCompactCountdown("2026-12-19T12:25:00Z", now)).toBe("25m left");
  expect(formatCompactCountdown("2026-12-19T11:00:00Z", now)).toBeNull();
});

test("derives juror initials and maps assignees by slice", () => {
  expect(jurorInitials("Astrid Lind")).toBe("AL");
  expect(jurorInitials("Kalle")).toBe("KA");
  expect(jurorInitials("  ")).toBe("?");

  const bySlice = assigneesBySlice({
    round: { id: "r1", split_by: "topic" },
    jurors: [
      {
        id: "j1",
        name: "Astrid Lind",
        ballots: [ballot({ round_id: "r1", topic_id: "t1", submitted_at: "2026-12-01T12:00:00Z" })],
      },
      {
        id: "j2",
        name: "Henrik Dal",
        ballots: [{ ...ballot({ round_id: "r1", topic_id: "t1" }), votes: 4 }],
      },
    ],
  });

  expect(bySlice.get("t1")).toEqual([
    { id: "j1", name: "Astrid Lind", initials: "AL", status: "done", votes: 0 },
    { id: "j2", name: "Henrik Dal", initials: "HD", status: "in_progress", votes: 4 },
  ]);
});
