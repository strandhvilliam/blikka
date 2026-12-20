import { expect, test } from "bun:test";
import { describeShortlist, roundState, scopeSummary, tiedForTop } from "./rounds.ts";

const now = new Date("2026-12-01T12:00:00Z");
const before = "2026-12-01T10:00:00Z";
const after = "2026-12-01T14:00:00Z";

test("roundState resolves draft, open, closed, and expired deadline", () => {
  expect(roundState({ status: "draft", closes_at: null }, now)).toBe("Draft");
  expect(roundState({ status: "open", closes_at: null }, now)).toBe("Open");
  expect(roundState({ status: "open", closes_at: after }, now)).toBe("Open");
  expect(roundState({ status: "open", closes_at: before }, now)).toBe("Closed");
  expect(roundState({ status: "open", closes_at: now.toISOString() }, now)).toBe("Closed");
  expect(roundState({ status: "closed", closes_at: after }, now)).toBe("Closed");
});

test("describeShortlist summarizes all four voting styles", () => {
  expect(describeShortlist({ shortlist_size: 1, ranking: "none" })).toBe("Pick 1");
  expect(describeShortlist({ shortlist_size: 3, ranking: "none" })).toBe("Pick 3");
  expect(describeShortlist({ shortlist_size: 5, ranking: "favorite" })).toBe("Pick 5 + 1 favorite");
  expect(describeShortlist({ shortlist_size: 5, ranking: "ranked" })).toBe("Rank top 5");
});

test("scopeSummary formats topic, class, all, custom, and optional division", () => {
  const names = {
    topics: [{ id: "t1", name: "Shadows", position: 1 }],
    classes: [{ id: "c1", name: "24h" }],
    divisions: [{ id: "d1", name: "Mobile" }],
  };

  expect(
    scopeSummary({ scope: "topic", target: "photo", topic_id: "t1", class_id: null, division_id: null }, names),
  ).toBe("1. Shadows");

  expect(
    scopeSummary({ scope: "class", target: "series", topic_id: null, class_id: "c1", division_id: "d1" }, names),
  ).toBe("24h series · Mobile");

  expect(
    scopeSummary({ scope: "all", target: "photo", topic_id: null, class_id: null, division_id: null }, names),
  ).toBe("All photos");

  expect(
    scopeSummary({ scope: "custom", target: "photo", topic_id: null, class_id: null, division_id: null }, names),
  ).toBe("Selected photos");
});

test("tiedForTop detects ties on top_picks or picks", () => {
  expect(
    tiedForTop([
      { id: "a", picks: 5, top_picks: 0 },
      { id: "b", picks: 5, top_picks: 0 },
      { id: "c", picks: 2, top_picks: 0 },
    ]).map((item) => item.id),
  ).toEqual(["a", "b"]);

  expect(
    tiedForTop([
      { id: "a", picks: 5, top_picks: 2 },
      { id: "b", picks: 5, top_picks: 1 },
    ]),
  ).toEqual([]);
});
