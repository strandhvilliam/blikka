import { expect, test } from "bun:test";
import { availableTopics, type ClassRange, finishesAt, statusAt, topicWindows } from "./availableTopics.ts";

const now = new Date("2026-12-01T12:00:00Z");

const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const hourAgo = at(-60);
const inAnHour = at(60);

type Options = {
  opensAt?: Date | null;
  closesAt?: Date | null;
  topicsInSequence?: boolean;
  minutesPerTopic?: number | null;
  registered?: Date;
  submitted?: Record<string, Date>;
  windows?: Record<string, { opensAt?: Date | null; closesAt?: Date | null }>;
  range?: ClassRange | null;
};

const inputs = ({
  opensAt = hourAgo,
  closesAt = null,
  topicsInSequence = false,
  minutesPerTopic = null,
  registered = at(-120),
  submitted = {},
  windows = {},
  range = null,
}: Options) =>
  [
    {
      opensAt,
      closesAt,
      topicsInSequence,
      minutesPerTopic,
      topics: ["a", "b", "c"].map((id, index) => ({
        id,
        position: index + 1,
        opensAt: null,
        closesAt: null,
        ...windows[id],
      })),
    },
    { createdAt: registered, class: range },
    Object.entries(submitted).map(([topicId, createdAt]) => ({ topicId, createdAt })),
  ] as const;

const run = (options: Options) => availableTopics(...inputs(options), now);

const statuses = (options: Parameters<typeof run>[0]) => run(options).map((topic) => topic.status);

test("every topic is locked until the window opens, and a null opens_at never opens", () => {
  expect(statuses({ opensAt: null })).toEqual(["locked", "locked", "locked"]);
  expect(statuses({ opensAt: inAnHour })).toEqual(["locked", "locked", "locked"]);
  expect(statuses({ opensAt: inAnHour, topicsInSequence: true })).toEqual(["locked", "locked", "locked"]);
});

test("an open window opens every topic not yet submitted, with or without a deadline", () => {
  expect(statuses({ submitted: { a: hourAgo } })).toEqual(["done", "open", "open"]);
  expect(statuses({ closesAt: inAnHour })).toEqual(["open", "open", "open"]);
  expect(statuses({ opensAt: now })).toEqual(["open", "open", "open"]);
});

test("once the window closes, a topic not submitted is missed and a submitted one stays done", () => {
  expect(statuses({ closesAt: now, submitted: { b: hourAgo } })).toEqual(["missed", "done", "missed"]);
  expect(statuses({ opensAt: null, closesAt: hourAgo })).toEqual(["missed", "missed", "missed"]);
  expect(statuses({ closesAt: now, topicsInSequence: true, submitted: { a: hourAgo } })).toEqual([
    "done",
    "missed",
    "missed",
  ]);
});

test("in sequence, the next topic waits for the previous one's submission when there's no time limit", () => {
  expect(statuses({ topicsInSequence: true })).toEqual(["open", "locked", "locked"]);
  expect(statuses({ topicsInSequence: true, submitted: { a: at(-30) } })).toEqual(["done", "open", "locked"]);
  expect(statuses({ topicsInSequence: true, submitted: { a: at(-30), b: at(-10) } })).toEqual(["done", "done", "open"]);
});

test("a time limit runs from registering, and finishing early unlocks the next topic at once", () => {
  const limited = { topicsInSequence: true, minutesPerTopic: 30, registered: at(-20) };
  expect(run(limited).map(({ status, closesAt }) => ({ status, closesAt }))).toEqual([
    { status: "open", closesAt: at(10) },
    { status: "locked", closesAt: null },
    { status: "locked", closesAt: null },
  ]);
  expect(run({ ...limited, submitted: { a: at(-15) } })[1]).toEqual({
    id: "b",
    position: 2,
    opensAt: null,
    status: "open",
    closesAt: at(15),
  });
});

test("a topic whose time runs out is missed and the next one unlocks at its deadline", () => {
  const limited = { topicsInSequence: true, minutesPerTopic: 30 };
  expect(run({ ...limited, registered: at(-40) }).map(({ status, closesAt }) => ({ status, closesAt }))).toEqual([
    { status: "missed", closesAt: null },
    { status: "open", closesAt: at(20) },
    { status: "locked", closesAt: null },
  ]);
  expect(statuses({ ...limited, opensAt: at(-100), registered: at(-100) })).toEqual(["missed", "missed", "missed"]);
});

test("registering before the window opens starts the clock when it opens", () => {
  const limited = { topicsInSequence: true, minutesPerTopic: 30, registered: at(-600), opensAt: at(-10) };
  expect(run(limited)[0]).toEqual({ id: "a", position: 1, opensAt: null, status: "open", closesAt: at(20) });
});

test("a topic's deadline is never past the competition's", () => {
  const limited = { topicsInSequence: true, minutesPerTopic: 30, registered: at(-20), closesAt: at(5) };
  expect(run(limited)[0]).toEqual({ id: "a", position: 1, opensAt: null, status: "open", closesAt: at(5) });
});

test("a done topic keeps its deadline, so it can be replaced until then", () => {
  const limited = { topicsInSequence: true, minutesPerTopic: 30, registered: at(-20), submitted: { a: at(-15) } };
  expect(run(limited)[0]).toEqual({ id: "a", position: 1, opensAt: null, status: "done", closesAt: at(10) });
  expect(run({ submitted: { a: hourAgo } })[0]).toEqual({
    id: "a",
    position: 1,
    opensAt: null,
    status: "done",
    closesAt: null,
  });
});

test("topics keep their fields and order", () => {
  expect(
    availableTopics(
      {
        opensAt: hourAgo,
        closesAt: null,
        topicsInSequence: false,
        minutesPerTopic: null,
        topics: [{ id: "b", position: 1, name: "B", opensAt: null, closesAt: null }],
      },
      { createdAt: hourAgo, class: null },
      [],
      now,
    ),
  ).toEqual([{ id: "b", position: 1, name: "B", status: "open", opensAt: null, closesAt: null }]);
});

test("nothing opens before the competition, and a topic's own opens_at can only hold it back", () => {
  expect(statuses({ opensAt: null, windows: { a: { opensAt: hourAgo } } })).toEqual(["locked", "locked", "locked"]);
  expect(statuses({ opensAt: inAnHour, windows: { b: { opensAt: hourAgo } } })).toEqual(["locked", "locked", "locked"]);
  expect(statuses({ windows: { b: { opensAt: at(-1) }, c: { opensAt: inAnHour } } })).toEqual([
    "open",
    "open",
    "locked",
  ]);
});

test("a topic closes at its own closes_at or the competition's, whichever comes first", () => {
  expect(
    run({ windows: { a: { closesAt: at(-1) }, b: { closesAt: at(30) } } }).map(({ status, closesAt }) => ({
      status,
      closesAt,
    })),
  ).toEqual([
    { status: "missed", closesAt: null },
    { status: "open", closesAt: at(30) },
    { status: "open", closesAt: null },
  ]);
  expect(run({ closesAt: at(10), windows: { a: { closesAt: at(30) } } })[0]?.closesAt).toEqual(at(10));
  expect(statuses({ windows: { a: { opensAt: inAnHour, closesAt: at(-1) } } })).toEqual(["missed", "open", "open"]);
  expect(statuses({ windows: { a: { closesAt: at(-1) } }, submitted: { a: at(-30) } })).toEqual([
    "done",
    "open",
    "open",
  ]);
});

test("a locked topic shows when the windows open it, and not when the previous topic decides", () => {
  const scheduled = run({ windows: { b: { opensAt: inAnHour } } });
  expect(scheduled.map(({ status, opensAt }) => ({ status, opensAt }))).toEqual([
    { status: "open", opensAt: null },
    { status: "locked", opensAt: inAnHour },
    { status: "open", opensAt: null },
  ]);
  expect(
    run({ opensAt: inAnHour, windows: { a: { opensAt: at(30) }, b: { opensAt: at(90) } } }).map((t) => t.opensAt),
  ).toEqual([inAnHour, at(90), inAnHour]);
  expect(run({ opensAt: null })[0]?.opensAt).toBeNull();
  expect(run({ topicsInSequence: true, minutesPerTopic: 30, registered: at(-10) })[1]?.opensAt).toBeNull();
});

test("in sequence, a topic waits for both the previous one and its own window", () => {
  const timed = { topicsInSequence: true, windows: { b: { opensAt: inAnHour } } };
  expect(statuses({ ...timed, submitted: { a: at(-30) } })).toEqual(["done", "locked", "locked"]);
  expect(run({ ...timed, submitted: { a: at(-30) } })[1]?.opensAt).toEqual(inAnHour);
  expect(statuses({ topicsInSequence: true, windows: { b: { opensAt: hourAgo } } })).toEqual([
    "open",
    "locked",
    "locked",
  ]);

  const limited = {
    topicsInSequence: true,
    minutesPerTopic: 30,
    windows: { b: { opensAt: at(-10) } },
    submitted: { a: at(-50) },
  };

  expect(run(limited)[1]).toEqual({ id: "b", position: 2, opensAt: null, status: "open", closesAt: at(20) });
});

test("a class sees only the topics in its range, and its sequence starts at its first topic", () => {
  expect(run({ range: { firstPosition: 2, topicCount: 2 } }).map((topic) => topic.id)).toEqual(["b", "c"]);
  expect(statuses({ range: { firstPosition: 2, topicCount: 2 }, topicsInSequence: true })).toEqual(["open", "locked"]);
  expect(run({ range: { firstPosition: 3, topicCount: 5 } }).map((topic) => topic.id)).toEqual(["c"]);
  expect(run({ range: { firstPosition: 1, topicCount: 1 }, submitted: { b: hourAgo } })).toHaveLength(1);
});

test("finishesAt is the first moment no topic is open or locked, so it can be stored and compared with the time", () => {
  const setups: Options[] = [
    {},
    { closesAt: inAnHour },
    { submitted: { a: at(-90), b: at(-80), c: at(-70) } },
    { closesAt: inAnHour, submitted: { b: at(-30) } },
    { topicsInSequence: true, minutesPerTopic: 30 },
    { topicsInSequence: true, minutesPerTopic: 30, submitted: { a: at(-50) } },
    { topicsInSequence: true, minutesPerTopic: 45, closesAt: inAnHour, registered: at(-30) },
    { topicsInSequence: true, minutesPerTopic: 30, windows: { b: { closesAt: at(-20) }, c: { opensAt: at(90) } } },
    { opensAt: inAnHour, closesAt: at(120), range: { firstPosition: 2, topicCount: 2 } },
    { opensAt: null, closesAt: at(-10) },
  ];

  for (const options of setups) {
    const windows = topicWindows(...inputs(options));
    const finishes = finishesAt(windows);

    // Stored values only need to hold from the last write on.
    const from = Math.max(
      -240,
      ...Object.values(options.submitted ?? {}).map((date) => (date.getTime() - now.getTime()) / 60_000),
    );

    for (let minutes = from; minutes <= 300; minutes += 5) {
      const time = at(minutes);
      const left = windows.some((window) => ["open", "locked"].includes(statusAt(window, time)));
      expect([options, minutes, !left]).toEqual([options, minutes, finishes !== null && finishes <= time]);
    }
  }
});

test("a pre-added participant's timer starts when they register, not when the organizer added them", () => {
  const result = availableTopics(
    {
      opensAt: at(-120),
      closesAt: null,
      topicsInSequence: true,
      minutesPerTopic: 30,
      topics: [
        { id: "a", position: 1, opensAt: null, closesAt: null },
        { id: "b", position: 2, opensAt: null, closesAt: null },
      ],
    },
    { createdAt: at(-120), registeredAt: at(-10), class: null },
    [],
    now,
  );

  expect(result[0]).toMatchObject({ id: "a", status: "open", closesAt: at(20) });
  expect(result[1]).toMatchObject({ id: "b", status: "locked" });
});
