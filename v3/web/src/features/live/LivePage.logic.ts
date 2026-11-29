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
  // Several open at once: every topic with its action.
  | { state: "list"; total: number; done: number; topics: NumberedTopic[] }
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

  if (open.length > 1) {
    return { state: "list", total, done, topics: numbered };
  }

  const current = open[0] ?? locked[0];

  if (!current) {
    return { state: "finished", total, done, closed: false, topics: numbered };
  }

  return {
    state: "focus",
    total,
    current,
    past: numbered.filter((topic) => topic.status === "done" || topic.status === "missed"),
    upcoming: locked.filter((topic) => topic !== current),
  };
}

// A done topic takes a new photo until its own deadline.
export const replaceable = (topic: LiveTopic, now: Date) =>
  topic.status === "done" && (topic.closes_at === null || new Date(topic.closes_at) > now);

// "14:00" today, "Mon 30 Nov 14:00" on another day, in the event's zone.
export function clockTime(iso: string, { zone, locale, now }: { zone: string; locale: Locale; now: Date }) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(dateLocales[locale], { timeZone: zone, ...options }).format(new Date(iso));

  const time = format({ hour: "2-digit", minute: "2-digit" });
  const today = toWallClock(new Date(iso), zone).slice(0, 10) === toWallClock(now, zone).slice(0, 10);

  return today ? time : `${format({ weekday: "short", day: "numeric", month: "short" }).replaceAll(".", "")} ${time}`;
}

// "4:05" or "1:02:05", for a countdown.
export function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const pad = (n: number) => String(n).padStart(2, "0");

  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
