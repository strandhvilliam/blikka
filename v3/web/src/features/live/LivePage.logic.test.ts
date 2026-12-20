import { expect, test } from "bun:test";
import type { LiveTopic } from "@/api/live.ts";
import {
  clockTime,
  countdown,
  fillRoll,
  headingRepeatsCompetitionName,
  liveView,
  replaceable,
  rollState,
  shotAt,
  topicsPollInterval,
} from "./LivePage.logic.ts";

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

test("several open at once is a marathon's roll, every topic with how many are done", () => {
  const view = liveView([topic("done"), topic("open"), topic("open"), topic("missed")], event, now);

  expect(view).toMatchObject({ state: "roll", total: 4, done: 1 });
  expect(view.state === "roll" && view.topics.map((t) => t.number)).toEqual([1, 2, 3, 4]);
});

test("a marathon with one topic left open is still the roll: the done ones share its deadline", () => {
  const view = liveView(
    [topic("done", { closes_at: later }), topic("done", { closes_at: later }), topic("open", { closes_at: later })],
    event,
    now,
  );

  expect(view).toMatchObject({ state: "roll", done: 2 });
});

test("a marathon handed in in full or closed shows the finished screen", () => {
  const closed = { opens_at: earlier, closes_at: "2026-11-29T10:00:00Z" };
  const handedIn = [topic("done", { closes_at: later }), topic("done", { closes_at: later })];

  expect(liveView(handedIn, event, now)).toMatchObject({ state: "finished", closed: false, done: 2, total: 2 });
  expect(liveView([...handedIn, topic("missed")], closed, now)).toMatchObject({
    state: "finished",
    closed: true,
    done: 2,
    total: 3,
  });
});

test("by camera, the open topic is the focus, with done and missed ones behind it and the ones to come ahead", () => {
  const view = liveView(
    [topic("done"), topic("missed"), topic("open", { closes_at: later }), topic("locked", { opens_at: later })],
    event,
    now,
  );

  if (view.state !== "focus") {
    throw new Error(`expected focus view, got ${view.state}`);
  }

  expect(view.current.number).toBe(3);
  expect(view.past.map((t) => t.status)).toEqual(["done", "missed"]);
  expect(view.upcoming.map((t) => t.number)).toEqual([4]);
});

test("by camera between two topics' windows, the next one to open is the focus", () => {
  const view = liveView([topic("done"), topic("locked", { opens_at: later }), topic("locked")], event, now);

  expect(view).toMatchObject({ state: "focus", current: { number: 2, opens_at: later } });
  expect(view.state === "focus" && view.upcoming.map((t) => t.number)).toEqual([3]);
});

test("by camera on the last topic, a done one still in its own window doesn't make it a roll", () => {
  const view = liveView(
    [topic("done", { closes_at: later }), topic("open", { closes_at: event.closes_at })],
    event,
    now,
  );

  expect(view).toMatchObject({ state: "focus", current: { number: 2 } });
});

test("a single topic is just its card", () => {
  const view = liveView([topic("open")], event, now);

  expect(view).toMatchObject({ state: "focus", total: 1, current: { number: 1 }, past: [], upcoming: [] });
});

test("headingRepeatsCompetitionName is true only for a single-topic focus whose title matches the event", () => {
  const single = liveView([topic("open", { name: "Golden Hour" })], event, now);
  const different = liveView([topic("open", { name: "Reflections" })], event, now);
  const multi = liveView([topic("open", { name: "Golden Hour" }), topic("locked")], event, now);
  const finished = liveView([topic("done", { name: "Golden Hour" })], event, now);

  expect(headingRepeatsCompetitionName(single, "Golden Hour")).toBe(true);
  expect(headingRepeatsCompetitionName(single, " golden hour ")).toBe(true);
  expect(headingRepeatsCompetitionName(different, "Golden Hour")).toBe(false);
  expect(headingRepeatsCompetitionName(multi, "Golden Hour")).toBe(false);
  expect(headingRepeatsCompetitionName(finished, "Golden Hour")).toBe(false);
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

test("once a by-camera event closes, it's finished and closed, whatever the topics say", () => {
  const closed = { opens_at: earlier, closes_at: "2026-11-29T10:00:00Z" };

  expect(liveView([topic("done"), topic("missed")], closed, now)).toMatchObject({
    state: "finished",
    closed: true,
    done: 1,
    total: 2,
  });
});

test("by camera with every topic done before close, it's finished but not closed", () => {
  const done = [topic("done", { closes_at: earlier }), topic("done", { closes_at: later })];

  expect(liveView(done, event, now)).toMatchObject({
    state: "finished",
    closed: false,
    done: 2,
    total: 2,
  });
});

test("photos picked at once fill the open topics in the order they were taken, and what doesn't fit is left over", () => {
  const topics = [topic("done"), topic("open"), topic("locked"), topic("open")].map((t, i) => ({
    ...t,
    number: i + 1,
  }));

  const photo = (name: string, lastModified: number) => ({ name, lastModified });

  const { picked, leftOver } = fillRoll(topics, [photo("c", 3), photo("a", 1), photo("b", 2)]);

  expect(picked).toEqual({ [topics[1]!.id]: photo("a", 1), [topics[3]!.id]: photo("b", 2) });
  expect(leftOver).toBe(1);
  expect(fillRoll(topics, [photo("a", 1)]).picked).toEqual({ [topics[1]!.id]: photo("a", 1) });
});

test("picking more photos fills remaining empty open topics and can start at a chosen slot", () => {
  const topics = [topic("open"), topic("open"), topic("open"), topic("open")].map((t, i) => ({
    ...t,
    number: i + 1,
  }));

  const photo = (name: string, lastModified: number) => ({ name, lastModified });
  const existing = { [topics[0]!.id]: photo("first", 1), [topics[2]!.id]: photo("third", 3) };

  const filled = fillRoll(topics, [photo("d", 4), photo("b", 2)], { existing });

  expect(filled.picked).toEqual({ [topics[1]!.id]: photo("b", 2), [topics[3]!.id]: photo("d", 4) });
  expect(filled.leftOver).toBe(0);

  const fromSecond = fillRoll(topics, [photo("x", 10), photo("y", 20), photo("z", 30)], {
    existing: { [topics[2]!.id]: photo("third", 3) },
    startAt: topics[1]!.id,
  });

  expect(fromSecond.picked).toEqual({ [topics[1]!.id]: photo("x", 10), [topics[3]!.id]: photo("y", 20) });
  expect(fromSecond.leftOver).toBe(1);
});

test("the roll counts what goes in, what replaces a done photo and which open topics still have none", () => {
  const view = liveView([topic("done"), topic("done"), topic("open"), topic("open"), topic("open")], event, now);

  if (view.state !== "roll") {
    throw new Error(`Expected the roll, got ${view.state}`);
  }

  const [, second, third] = view.topics;
  const roll = rollState(view, { [second!.id]: "new", [third!.id]: "picked" });

  expect(roll.slots.map((slot) => slot.kind)).toEqual(["done", "replacing", "picked", "empty", "empty"]);
  expect(roll.handIn.map((slot) => slot.photo)).toEqual(["new", "picked"]);
  expect(roll).toMatchObject({ missing: 2, filled: 3 });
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

test("a photo's time is the clock when it's from today, and the day with the clock when it isn't", () => {
  const options = { zone: "Europe/Stockholm", locale: "en" as const, now };

  expect(shotAt(new Date(later), options)).toBe("14:00");
  expect(shotAt(new Date("2026-10-30T13:02:00Z"), options)).toBe("30 Oct at 14:02");
  expect(shotAt(new Date("2026-10-30T13:02:00Z"), { ...options, locale: "sv" })).toBe("30 okt 14:02");
});

test("a countdown shows hours only when there are some", () => {
  expect(countdown(65_000)).toBe("1:05");
  expect(countdown(3_725_000)).toBe("1:02:05");
  expect(countdown(-5)).toBe("0:00");
});

test("topicsPollInterval polls only when waiting on a manual open or close", () => {
  const manual = { opens_at: null, closes_at: null };

  // Waiting to start: polls only when no opening time is scheduled.
  expect(topicsPollInterval([topic("locked")], manual, now)).toBe(15_000);
  expect(topicsPollInterval([topic("locked")], { opens_at: later, closes_at: null }, now)).toBe(false);
  expect(topicsPollInterval([topic("locked", { opens_at: later })], manual, now)).toBe(false);

  // Focus mode: polls on unscheduled current open/close, ignores unscheduled future sequential topics.
  expect(topicsPollInterval([topic("done"), topic("locked")], manual, now)).toBe(15_000);
  expect(topicsPollInterval([topic("done"), topic("locked", { opens_at: later })], manual, now)).toBe(false);
  expect(topicsPollInterval([topic("open"), topic("locked")], manual, now)).toBe(30_000);
  expect(topicsPollInterval([topic("open", { closes_at: later }), topic("locked")], event, now)).toBe(false);

  // Roll mode: polls faster if a locked topic has no open time, slower if an open topic has no close time.
  expect(topicsPollInterval([topic("open"), topic("open"), topic("locked")], manual, now)).toBe(15_000);
  expect(topicsPollInterval([topic("open"), topic("open")], manual, now)).toBe(30_000);
  expect(
    topicsPollInterval([topic("open", { closes_at: later }), topic("open", { closes_at: later })], event, now),
  ).toBe(false);

  // Finished or unloaded: stops polling.
  expect(topicsPollInterval([topic("done"), topic("missed")], manual, now)).toBe(false);
  expect(topicsPollInterval([topic("open")], { opens_at: earlier, closes_at: earlier }, now)).toBe(false);
  expect(topicsPollInterval(undefined, manual, now)).toBe(false);
});
