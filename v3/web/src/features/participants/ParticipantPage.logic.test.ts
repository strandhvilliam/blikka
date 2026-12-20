import { expect, test } from "bun:test";
import { adjacentParticipants, formatDuration, photoLayoutForTopics, stepViewing } from "./ParticipantPage.logic.ts";

test("photoLayoutForTopics picks single stage for 1, pair for 2, 3-up for 3/6/9, and 4-up for 4/8/12/24", () => {
  expect(photoLayoutForTopics(1)).toBe("single");
  expect(photoLayoutForTopics(2)).toBe("2");
  expect(photoLayoutForTopics(3)).toBe("3");
  expect(photoLayoutForTopics(6)).toBe("3");
  expect(photoLayoutForTopics(9)).toBe("3");
  expect(photoLayoutForTopics(4)).toBe("4");
  expect(photoLayoutForTopics(8)).toBe("4");
  expect(photoLayoutForTopics(12)).toBe("4");
  expect(photoLayoutForTopics(24)).toBe("4");
  expect(photoLayoutForTopics(0)).toBe("4");
});

test("formatDuration formats minutes, hours, and multi-day spans cleanly", () => {
  const start = new Date("2026-06-01T18:00:00Z");
  expect(formatDuration(start, new Date("2026-06-01T18:42:00Z"))).toBe("42 min");
  expect(formatDuration(start, new Date("2026-06-02T04:20:00Z"))).toBe("10 h 20 min");
  expect(formatDuration(start, new Date("2026-06-02T04:00:00Z"))).toBe("10 h");
  expect(formatDuration(start, new Date("2026-06-12T04:20:00Z"))).toBe("10 d 10 h");
});

test("adjacentParticipants returns position and neighbors when current participant is present", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  expect(adjacentParticipants(items, "a", 42)).toEqual({ position: 1, total: 42, prevId: null, nextId: "b" });
  expect(adjacentParticipants(items, "b", 42)).toEqual({ position: 2, total: 42, prevId: "a", nextId: "c" });
  expect(adjacentParticipants(items, "c", 42)).toEqual({ position: 3, total: 42, prevId: "b", nextId: null });
  expect(adjacentParticipants(items, "missing", 42)).toBeNull();
  expect(adjacentParticipants([{ id: "a" }], "a", 1)).toBeNull();
});

test("stepViewing wraps forward and backward across submitted photos", () => {
  const makeViewing = (topicId: string, position: number) => ({
    position,
    name: `Topic ${position}`,
    submission: {
      id: `sub-${position}`,
      participant_id: "p-1",
      topic_id: topicId,
      created_at: "2026-06-01T18:20:00Z",
      updated_at: "2026-06-01T18:20:00Z",
      photo: null,
    },
  });

  const first = makeViewing("t1", 1);
  const ordered = [first, makeViewing("t2", 2), makeViewing("t3", 3)];
  expect(stepViewing(ordered, "t1", 1)?.submission.topic_id).toBe("t2");
  expect(stepViewing(ordered, "t1", -1)?.submission.topic_id).toBe("t3");
  expect(stepViewing(ordered, "t3", 1)?.submission.topic_id).toBe("t1");
  expect(stepViewing([first], "t1", 1)).toBeNull();
});
