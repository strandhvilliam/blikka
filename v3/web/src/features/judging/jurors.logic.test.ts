import { describe, expect, it } from "bun:test";
import type { Juror, JurorBallot } from "@/api/jurors.ts";
import { ballotSliceId, filterJurors, resolveSelectedJuror, summarizeJurorBallots } from "./jurors.logic.ts";

const makeBallot = (overrides: Partial<JurorBallot> = {}): JurorBallot => ({
  id: "b-1",
  round_id: "r-1",
  round_name: "Topic jury",
  target: "photo",
  topic_id: null,
  class_id: null,
  division_id: null,
  votes: 0,
  submitted_at: null,
  created_at: "2026-12-19T12:00:00.000Z",
  ...overrides,
});

const makeJuror = (overrides: Partial<Juror> = {}): Juror => ({
  id: "j-1",
  competition_id: "c-1",
  name: "Anna Lind",
  email: "anna@example.com",
  note: null,
  expires_at: null,
  ballots: [],
  created_at: "2026-12-19T12:00:00.000Z",
  updated_at: "2026-12-19T12:00:00.000Z",
  ...overrides,
});

describe("jurors.logic", () => {
  it("summarizes juror ballots across topics, classes, divisions, and whole rounds", () => {
    expect(summarizeJurorBallots([])).toBe("No assignments");
    expect(
      summarizeJurorBallots([
        makeBallot({ id: "b-1", topic_id: "t-1" }),
        makeBallot({ id: "b-2", topic_id: "t-2" }),
        makeBallot({ id: "b-3", class_id: "cl-1" }),
      ]),
    ).toBe("2 topics · 1 class");
    expect(summarizeJurorBallots([makeBallot({ id: "b-1", division_id: "d-1" }), makeBallot({ id: "b-2" })])).toBe(
      "1 division · 1 round",
    );
  });

  it("extracts slice id from a ballot", () => {
    expect(ballotSliceId(makeBallot({ topic_id: "t-1" }))).toBe("t-1");
    expect(ballotSliceId(makeBallot({ class_id: "cl-1" }))).toBe("cl-1");
    expect(ballotSliceId(makeBallot({ division_id: "d-1" }))).toBe("d-1");
    expect(ballotSliceId(makeBallot())).toBeUndefined();
  });

  it("filters jurors by name, email, or note", () => {
    const jurors = [
      makeJuror({ id: "j-1", name: "Anna Lind", email: "anna@example.com", note: "Street photography" }),
      makeJuror({ id: "j-2", name: "Erik Holm", email: "erik@studio.se" }),
    ];

    expect(filterJurors(jurors, "")).toHaveLength(2);
    expect(filterJurors(jurors, "erik").map((j) => j.id)).toEqual(["j-2"]);
    expect(filterJurors(jurors, "studio.se").map((j) => j.id)).toEqual(["j-2"]);
    expect(filterJurors(jurors, "street").map((j) => j.id)).toEqual(["j-1"]);
    expect(filterJurors(jurors, "missing")).toEqual([]);
  });

  it("resolves selected juror or falls back to the first juror", () => {
    const jurors = [makeJuror({ id: "j-1" }), makeJuror({ id: "j-2", name: "Erik" })];

    expect(resolveSelectedJuror([], null)).toBeNull();
    expect(resolveSelectedJuror(jurors, null)?.id).toBe("j-1");
    expect(resolveSelectedJuror(jurors, "j-2")?.id).toBe("j-2");
    expect(resolveSelectedJuror(jurors, "deleted-id")?.id).toBe("j-1");
  });
});
