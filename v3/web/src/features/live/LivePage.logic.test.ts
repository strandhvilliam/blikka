import { expect, test } from "bun:test";
import type { LiveTopic } from "@/api/live.ts";
import { clockTime, countdown, liveView, replaceable } from "./LivePage.logic.ts";

const now = new Date("2026-11-29T10:30:00Z");
const later = "2026-11-29T13:00:00Z";
const earlier = "2026-11-29T09:00:00Z";
const event = { opens_at: earlier, closes_at: "2026-11-29T17:00:00Z" };

const topic = (status: LiveTopic["status"], extra: Partial<LiveTopic> = {}): LiveTopic => ({
  id: crypto.randomUUID(),
  position: 1,
  name: status === "locked" ? null : "Reflections",
  status,
  opens_at: null,
  closes_at: null,
  ...extra,
});

test("several open at once lists every topic with how many are done", () => {
  const view = liveView([topic("done"), topic("open"), topic("open"), topic("missed")], event, now);

  expect(view).toMatchObject({ state: "list", total: 4, done: 1 });
  expect(view.state === "list" && view.topics.map((t) => t.number)).toEqual([1, 2, 3, 4]);
});

test("by camera, the open topic is the focus, with done and missed ones behind it and the ones to come ahead", () => {
  const view = liveView(
    [topic("done"), topic("missed"), topic("open", { closes_at: later }), topic("locked", { opens_at: later })],
    event,
    now,
  );

  expect(view.state).toBe("focus");

  if (view.state === "focus") {
    expect(view.current.number).toBe(3);
    expect(view.past.map((t) => t.status)).toEqual(["done", "missed"]);
    expect(view.upcoming.map((t) => t.number)).toEqual([4]);
  }
});

test("by camera between two topics' windows, the next one to open is the focus", () => {
  const view = liveView([topic("done"), topic("locked", { opens_at: later }), topic("locked")], event, now);

  expect(view).toMatchObject({ state: "focus", current: { number: 2, opens_at: later } });
  expect(view.state === "focus" && view.upcoming.map((t) => t.number)).toEqual([3]);
});

test("a single topic is just its card", () => {
  const view = liveView([topic("open")], event, now);

  expect(view).toMatchObject({ state: "focus", total: 1, current: { number: 1 }, past: [], upcoming: [] });
});

test("before anything opens, it says when it starts: the earliest topic opening, else the event's", () => {
  expect(liveView([topic("locked", { opens_at: later }), topic("locked")], event, now)).toEqual({
    state: "waiting",
    total: 2,
    startsAt: later,
  });

  const notYet = { opens_at: later, closes_at: null };
  expect(liveView([topic("locked"), topic("locked")], notYet, now)).toMatchObject({ startsAt: later });

  // Opened by hand later: nobody knows when.
  expect(liveView([topic("locked")], { opens_at: null, closes_at: null }, now)).toMatchObject({ startsAt: null });
});

test("once the event closes, it's finished and closed, whatever the topics say", () => {
  const closed = { opens_at: earlier, closes_at: "2026-11-29T10:00:00Z" };

  expect(liveView([topic("done"), topic("missed")], closed, now)).toMatchObject({
    state: "finished",
    closed: true,
    done: 1,
    total: 2,
  });
});

test("with every topic done before close, it's finished but not closed", () => {
  expect(liveView([topic("done"), topic("done")], event, now)).toMatchObject({
    state: "finished",
    closed: false,
    done: 2,
    total: 2,
  });
});

test("a done topic can be replaced until its deadline", () => {
  expect(replaceable(topic("done", { closes_at: later }), now)).toBe(true);
  expect(replaceable(topic("done"), now)).toBe(true);
  expect(replaceable(topic("done", { closes_at: earlier }), now)).toBe(false);
  expect(replaceable(topic("open"), now)).toBe(false);
});

test("times read as the clock today, with the day otherwise, in the event's zone", () => {
  const options = { zone: "Europe/Stockholm", locale: "en" as const, now };

  expect(clockTime(later, options)).toBe("14:00");
  expect(clockTime("2026-11-30T13:00:00Z", options)).toBe("Mon 30 Nov 14:00");
  expect(clockTime("2026-11-30T13:00:00Z", { ...options, locale: "sv" })).toBe("mån 30 nov 14:00");
});

test("a countdown shows hours only when there are some", () => {
  expect(countdown(65_000)).toBe("1:05");
  expect(countdown(3_725_000)).toBe("1:02:05");
  expect(countdown(-5)).toBe("0:00");
});
