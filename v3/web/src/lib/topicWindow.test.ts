import { expect, test } from "bun:test";
import { topicWindow } from "./topicWindow.ts";

const now = new Date("2026-12-01T12:00:00Z");
const before = "2026-12-01T11:00:00.000Z";
const after = "2026-12-01T13:00:00.000Z";
const later = "2026-12-01T14:00:00.000Z";
const none = { opens_at: null, closes_at: null };
const open = { opens_at: before, closes_at: null };

test("nothing opens before the event, whatever the topic's own opening", () => {
  expect(topicWindow(none, none, now)).toEqual({ state: "not-open", opens: null, held: false });
  expect(topicWindow({ opens_at: before, closes_at: null }, none, now)).toEqual({
    state: "not-open",
    opens: null,
    held: false,
  });
  expect(topicWindow(none, { opens_at: after, closes_at: null }, now)).toEqual({
    state: "not-open",
    opens: after,
    held: false,
  });
  expect(topicWindow({ opens_at: later, closes_at: null }, { opens_at: after, closes_at: null }, now)).toEqual({
    state: "not-open",
    opens: later,
    held: false,
  });
});

test("in an open event, a topic is open unless its own opening is still ahead", () => {
  expect(topicWindow(none, open, now)).toEqual({ state: "open" });
  expect(topicWindow({ opens_at: before, closes_at: null }, open, now)).toEqual({ state: "open" });
  expect(topicWindow({ opens_at: after, closes_at: null }, open, now)).toEqual({
    state: "not-open",
    opens: after,
    held: true,
  });
});

test("the earlier closing wins, and only a topic's own can be undone", () => {
  expect(topicWindow({ opens_at: null, closes_at: before }, open, now)).toEqual({
    state: "closed",
    closedByTopic: true,
  });
  expect(topicWindow({ opens_at: before, closes_at: after }, { opens_at: null, closes_at: before }, now)).toEqual({
    state: "closed",
    closedByTopic: false,
  });
});
