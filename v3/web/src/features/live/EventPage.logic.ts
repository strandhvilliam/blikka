import { dateLocales } from "@/lib/locale.ts";
import type { Locale } from "@/paraglide/runtime.js";
import { toWallClock } from "@/lib/timeZone.ts";

type Options = { zone: string; locale: Locale; now: Date };

// day for an event within one day, otherwise opens and closes, either of which may be missing.
type EventWindow = {
  day?: string | undefined;
  opens?: string | undefined;
  closes?: string | undefined;
  zoneAbbr?: string | undefined;
};

// When an event runs, as briefly as stays clear: one date for an event within a day, no weekday on a span of days,
// and the year only when it isn't this one or the event runs into the next. A lone opening or closing keeps its
// weekday, since nothing else is competing for the space.
export function eventWindow(opens: string | null, closes: string | null, { zone, locale, now }: Options): EventWindow {
  const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(dateLocales[locale], { timeZone: zone, ...options }).format(new Date(iso));

  const yearOf = (iso: string) => format(iso, { year: "numeric" });
  const ends = [opens, closes].filter((iso) => iso !== null);
  const year = ends.some((iso) => yearOf(iso) !== yearOf(now.toISOString()) || yearOf(iso) !== yearOf(ends[0]!));

  // Swedish abbreviates a month with a full stop, which before the time reads "29 nov., 09:27", so it writes
  // "29 nov 09:27" instead.
  const date = (iso: string, weekday?: "short") => {
    const text = format(iso, { weekday, day: "numeric", month: "short", year: year ? "numeric" : undefined });

    return locale === "sv" ? text.replaceAll(".", "") : text;
  };

  const time = (iso: string) => format(iso, { hour: "2-digit", minute: "2-digit" });
  const at = (iso: string, weekday?: "short") => `${date(iso, weekday)}${locale === "sv" ? " " : ", "}${time(iso)}`;

  const zoneAbbr = ends[0]
    ? new Intl.DateTimeFormat(dateLocales[locale], { timeZone: zone, timeZoneName: "short" })
        .formatToParts(new Date(ends[0]))
        .find((part) => part.type === "timeZoneName")?.value
    : undefined;

  if (opens && closes) {
    const sameDay =
      toWallClock(new Date(opens), zone).slice(0, 10) === toWallClock(new Date(closes), zone).slice(0, 10);

    return sameDay
      ? { day: `${date(opens, "short")} · ${time(opens)}–${time(closes)}`, zoneAbbr }
      : { opens: at(opens), closes: at(closes), zoneAbbr };
  }

  return { opens: opens ? at(opens, "short") : undefined, closes: closes ? at(closes, "short") : undefined, zoneAbbr };
}
