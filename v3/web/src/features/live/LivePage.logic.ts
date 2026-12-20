import type { LiveCompetition, LiveTopic } from "@/api/live.ts";
import { dateLocales } from "@/lib/locale.ts";
import type { Locale } from "@/paraglide/runtime.js";
import { toWallClock } from "@/lib/timeZone.ts";
import { windowState } from "@/lib/window.ts";

// A topic with its place in the participant's own list, which is "Topic 3" even when their class starts at position 9.
export type NumberedTopic = LiveTopic & { number: number };

export type LiveView =
  // Nothing has opened: when it starts, if anyone knows.
  | { state: "waiting"; total: number; startsAt: string | null }
  // All at once (a marathon): the whole roll, handed in together.
  | { state: "roll"; total: number; done: number; topics: NumberedTopic[] }
  // One at a time: the open topic, or the next to open, with what's behind and ahead of it.
  | { state: "focus"; total: number; current: NumberedTopic; past: NumberedTopic[]; upcoming: NumberedTopic[] }
  // Nothing left to do, or nothing more can be done: done, missed or closed.
  | { state: "finished"; total: number; done: number; closed: boolean; topics: NumberedTopic[] };

// What the participant's page shows, read from the topics' statuses alone: all at once (a marathon) or one window at a
// time (by camera). Which of those an event is stays the Api's business (ADR-0009); the page only sees the statuses.
export function liveView(
  topics: ReadonlyArray<LiveTopic>,
  competition: Pick<LiveCompetition, "opens_at" | "closes_at">,
  now: Date,
): LiveView {
  const numbered = topics.map((topic, index) => ({ ...topic, number: index + 1 }));
  const total = numbered.length;
  const done = numbered.filter((topic) => topic.status === "done").length;
  const open = numbered.filter((topic) => topic.status === "open");
  const locked = numbered.filter((topic) => topic.status === "locked");

  if (windowState(competition, now) === "closed") {
    return { state: "finished", total, done, closed: true, topics: numbered };
  }

  if (locked.length === total) {
    const known = locked.flatMap((topic) => (topic.opens_at ? [topic.opens_at] : []));
    const opens = competition.opens_at && new Date(competition.opens_at) > now ? [competition.opens_at] : [];
    const [startsAt = null] = [...known, ...opens].toSorted((a, b) => Date.parse(a) - Date.parse(b));

    return { state: "waiting", total, startsAt };
  }

  const current = open[0] ?? locked[0];

  if (!current) {
    return { state: "finished", total, done, closed: false, topics: numbered };
  }

  // A marathon opens its topics together, so the open and done ones share one deadline and none wait behind them; one
  // at a time, each window has its own. A by-camera event without a time limit reads as a roll once nothing is locked.
  const takes = numbered.filter((topic) => topic.status === "open" || topic.status === "done");

  const together =
    open.length > 1 ||
    (takes.length > 1 && locked.length === 0 && new Set(takes.map((topic) => topic.closes_at)).size === 1);

  if (together) {
    return { state: "roll", total, done, topics: numbered };
  }

  return {
    state: "focus",
    total,
    current,
    past: numbered.filter((topic) => topic.status === "done" || topic.status === "missed"),
    upcoming: locked.filter((topic) => topic !== current),
  };
}

// True when a single-topic focus heading already displays the competition's own name, so the header pill shouldn't
// repeat it.
export const headingRepeatsCompetitionName = (view: LiveView, competitionName: string): boolean =>
  view.state === "focus" &&
  view.total === 1 &&
  view.current.name !== null &&
  view.current.name.trim().toLocaleLowerCase() === competitionName.trim().toLocaleLowerCase();

const WAIT_POLL = 15_000;
const OPEN_POLL = 30_000;

// Polls only while the participant is waiting on an organizer to open or close by hand. Scheduled windows use
// useRefetchAt instead, and finished events stop polling.
export function topicsPollInterval(
  topics: ReadonlyArray<LiveTopic> | undefined,
  competition: Pick<LiveCompetition, "opens_at" | "closes_at">,
  now: Date,
): number | false {
  if (!topics) {
    return false;
  }

  const view = liveView(topics, competition, now);

  if (view.state === "waiting") {
    return view.startsAt === null ? WAIT_POLL : false;
  }

  if (view.state === "focus") {
    if (view.current.status === "locked") {
      return view.current.opens_at === null ? WAIT_POLL : false;
    }

    return view.current.closes_at === null ? OPEN_POLL : false;
  }

  if (view.state === "roll") {
    if (view.topics.some((topic) => topic.status === "locked" && topic.opens_at === null)) {
      return WAIT_POLL;
    }

    return view.topics.some((topic) => topic.status === "open" && topic.closes_at === null) ? OPEN_POLL : false;
  }

  return false;
}

// A done topic takes a new photo until its own deadline.
export const replaceable = (topic: LiveTopic, now: Date) =>
  topic.status === "done" && (topic.closes_at === null || new Date(topic.closes_at) > now);

// The photos picked at once, by capture time, into the empty open topics in order (optionally starting from one slot).
// Past the last empty open topic they're left over.
export function fillRoll<P extends { lastModified: number }>(
  topics: ReadonlyArray<NumberedTopic>,
  photos: P[],
  options?: { existing?: Readonly<Record<string, P>>; startAt?: string },
) {
  const existing = options?.existing;
  const startIndex = options?.startAt ? topics.findIndex((topic) => topic.id === options.startAt) : 0;
  const from = startIndex >= 0 ? topics.slice(startIndex) : topics;
  const slots = from.filter((topic) => topic.status === "open" && (!existing || !(topic.id in existing)));
  const sorted = photos.toSorted((a, b) => a.lastModified - b.lastModified);

  return {
    picked: Object.fromEntries(slots.slice(0, sorted.length).map((topic, index) => [topic.id, sorted[index]!])),
    leftOver: sorted.length - Math.min(sorted.length, slots.length),
  };
}

export type RollSlot<P> =
  | { kind: "empty" | "done" | "locked" | "missed"; topic: NumberedTopic; photo: null }
  // A photo waiting to be handed in, for an open topic or in place of a done one's.
  | { kind: "picked" | "replacing"; topic: NumberedTopic; photo: P };

// Each topic's slot, and what handing in would do: how many photos go and how many open topics are left without one.
export function rollState<P>(view: Extract<LiveView, { state: "roll" }>, picked: Readonly<Record<string, P>>) {
  const slots = view.topics.map((topic): RollSlot<P> => {
    const photo = picked[topic.id];

    if (topic.status === "open") {
      return photo ? { kind: "picked", topic, photo } : { kind: "empty", topic, photo: null };
    }

    if (topic.status === "done" && photo) {
      return { kind: "replacing", topic, photo };
    }

    return { kind: topic.status, topic, photo: null };
  });

  const handIn = slots.filter((slot): slot is RollSlot<P> & { photo: P } => slot.photo !== null);
  const missing = slots.filter((slot) => slot.kind === "empty").length;

  return {
    slots,
    handIn,
    missing,
    filled: slots.filter((slot) => slot.kind === "done" || slot.kind === "picked" || slot.kind === "replacing").length,
  };
}

export { clockTime } from "@/lib/timeZone.ts";

// When a photo was taken: "14:02" today, "30 Oct at 14:02" on another day, in the event's zone.
export function shotAt(at: Date, { zone, locale, now }: { zone: string; locale: Locale; now: Date }) {
  const today = toWallClock(at, zone).slice(0, 10) === toWallClock(now, zone).slice(0, 10);

  const options: Intl.DateTimeFormatOptions = today
    ? { hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };

  return new Intl.DateTimeFormat(dateLocales[locale], { timeZone: zone, ...options }).format(at).replaceAll(".", "");
}

// "4:05" or "1:02:05", for a countdown.
export function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const pad = (n: number) => String(n).padStart(2, "0");

  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// Reduced aspect ratio like "3:2" or "4:5", falling back to raw pixel dimensions for odd crops.
export function aspectLabel(width: number, height: number) {
  if (width <= 0 || height <= 0) {
    return "";
  }

  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const divisor = gcd(width, height);
  const w = width / divisor;
  const h = height / divisor;

  return w <= 21 && h <= 21 ? `${w}:${h}` : `${width}×${height}`;
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
