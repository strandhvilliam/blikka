import type { Locale } from "@/paraglide/runtime.js";
import { dateLocales } from "./locale.ts";

const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export const stamp = (wallClock: string): string =>
  `${wallClock.slice(8, 10)} ${months[Number(wallClock.slice(5, 7)) - 1]} ${wallClock.slice(11, 16)}`;

export const toWallClock = (date: Date, timeZone: string): string => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );

  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};

export const fromWallClock = (wallClock: string, timeZone: string): Date => {
  const asUtc = new Date(`${wallClock}Z`).getTime();
  const offsetAt = (t: number) => new Date(`${toWallClock(new Date(t), timeZone)}Z`).getTime() - t;

  return new Date(asUtc - offsetAt(asUtc - offsetAt(asUtc)));
};

// What a date and time field holds for an instant the Api stores, and back. An empty field is no time set.
export const wallClockOf = (iso: string | null, timeZone: string) => (iso ? toWallClock(new Date(iso), timeZone) : "");

export const instantOf = (wallClock: string, timeZone: string) =>
  wallClock ? fromWallClock(wallClock, timeZone).toISOString() : null;

export const formatIn = (date: Date | string, timeZone: string, locale = "en-GB"): string =>
  new Intl.DateTimeFormat(locale, { timeZone, dateStyle: "medium", timeStyle: "short" }).format(new Date(date));

export const clock = (at: Date | string, timeZone: string): string =>
  new Intl.DateTimeFormat("en-GB", { timeZone, timeStyle: "short" }).format(new Date(at));

// "14:00" today, "Mon 30 Nov 14:00" on another day, in the event's zone.
export function clockTime(iso: string, { zone, locale, now }: { zone: string; locale: Locale; now: Date }) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(dateLocales[locale], { timeZone: zone, ...options }).format(new Date(iso));

  const time = format({ hour: "2-digit", minute: "2-digit" });
  const today = toWallClock(new Date(iso), zone).slice(0, 10) === toWallClock(now, zone).slice(0, 10);

  return today ? time : `${format({ weekday: "short", day: "numeric", month: "short" }).replaceAll(".", "")} ${time}`;
}

// "Europe/Stockholm" reads "Europe/Stockholm", "America/New_York" reads "America/New York".
export const zoneName = (timeZone: string) => timeZone.replaceAll("_", " ");

const formatDay = (date: Date | string, timeZone: string): string =>
  new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "medium" }).format(new Date(date));

const windowText = (opens: Date | string | null, closes: Date | string | null, timeZone: string): string => {
  if (!opens && !closes) {
    return "No date yet";
  }

  if (!closes) {
    return `From ${formatDay(opens!, timeZone)}`;
  }

  if (!opens) {
    return `Until ${formatDay(closes, timeZone)}`;
  }

  const from = formatDay(opens, timeZone);
  const to = formatDay(closes, timeZone);

  if (from === to) {
    return to;
  }

  return `${from.slice(-4) === to.slice(-4) ? from.slice(0, -5) : from} → ${to}`;
};

export const formatWindow = (
  opens: Date | string | null,
  closes: Date | string | null,
  timeZone: string,
  shownYear?: string,
): string => {
  const text = windowText(opens, closes, timeZone);

  return shownYear && text.endsWith(` ${shownYear}`) ? text.slice(0, -shownYear.length - 1) : text;
};

export const timeZones = (current: string): string[] => [...new Set([current, ...Intl.supportedValuesOf("timeZone")])];
