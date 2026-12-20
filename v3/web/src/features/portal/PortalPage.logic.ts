import type { Ballot } from "@/api/ballots.ts";
import type { LiveEvent } from "@/api/live.ts";
import { dateLocales } from "@/lib/locale.ts";
import { roundState } from "@/lib/rounds.ts";
import { type Window, windowState } from "@/lib/window.ts";
import type { Locale } from "@/paraglide/runtime.js";

// Closed events are the quiet archive. Anything still ahead of its close is active: live events first, then
// upcoming ones, keeping each group in the order it arrived.
export function splitPortalEvents<T extends Window>(events: ReadonlyArray<T>, now = new Date()) {
  const open: T[] = [];
  const upcoming: T[] = [];
  const past: T[] = [];

  for (const event of events) {
    const state = windowState(event, now);

    if (state === "closed") {
      past.push(event);
    } else if (state === "open") {
      open.push(event);
    } else {
      upcoming.push(event);
    }
  }

  return { active: [...open, ...upcoming], past };
}

export type PortalBallot = {
  ballot: Ballot;
  slug: string;
  organizationName: string;
};

// Open participant ballots the caller hasn't submitted yet, matched to their event for linking and context.
// Submitted ballots stay reachable on the event page so /portal stays quiet once they've voted.
export function openPortalBallots(
  ballots: ReadonlyArray<Ballot>,
  events: ReadonlyArray<Pick<LiveEvent, "competition_id" | "slug" | "organization_name">>,
  now = new Date(),
): PortalBallot[] {
  const byCompetition = new Map(events.map((event) => [event.competition_id, event]));
  const result: PortalBallot[] = [];

  for (const ballot of ballots) {
    if (ballot.submitted_at || ballot.ineligible_reason !== null || roundState(ballot, now) !== "Open") {
      continue;
    }

    const event = byCompetition.get(ballot.competition_id);

    if (!event) {
      continue;
    }

    result.push({ ballot, slug: event.slug, organizationName: event.organization_name });
  }

  return result;
}

// Short month and year for a past event row (for example, "Nov 2026"), or null if the event has no dates.
export function eventMonthYear(
  event: Pick<LiveEvent, "opens_at" | "closes_at" | "time_zone">,
  locale: Locale,
): string | null {
  const iso = event.closes_at ?? event.opens_at;

  if (!iso) {
    return null;
  }

  return new Intl.DateTimeFormat(dateLocales[locale], {
    month: "short",
    year: "numeric",
    timeZone: event.time_zone,
  }).format(new Date(iso));
}

export type PortalClubSummary = {
  readonly name: string;
  readonly events: number;
  readonly photos: number;
};

export type PortalSummary = {
  readonly totalPhotos: number;
  readonly totalEvents: number;
  readonly clubs: ReadonlyArray<PortalClubSummary>;
  readonly sinceLabel: string | null;
};

export function portalSummary(
  events: ReadonlyArray<
    Pick<LiveEvent, "organization_name" | "submission_count" | "opens_at" | "closes_at" | "time_zone">
  >,
  locale: Locale,
): PortalSummary {
  let totalPhotos = 0;
  let earliestMs = Number.POSITIVE_INFINITY;
  let earliestZone = "UTC";
  const clubMap = new Map<string, { events: number; photos: number }>();

  for (const event of events) {
    totalPhotos += event.submission_count;

    const existing = clubMap.get(event.organization_name);

    if (existing) {
      existing.events += 1;
      existing.photos += event.submission_count;
    } else {
      clubMap.set(event.organization_name, { events: 1, photos: event.submission_count });
    }

    const iso = event.opens_at ?? event.closes_at;

    if (iso) {
      const ms = Date.parse(iso);

      if (ms < earliestMs) {
        earliestMs = ms;
        earliestZone = event.time_zone;
      }
    }
  }

  const clubs: PortalClubSummary[] = [];

  for (const [name, counts] of clubMap) {
    clubs.push({ name, events: counts.events, photos: counts.photos });
  }

  clubs.sort((a, b) => b.events - a.events || b.photos - a.photos || a.name.localeCompare(b.name));

  const sinceLabel = Number.isFinite(earliestMs)
    ? new Intl.DateTimeFormat(dateLocales[locale], {
        month: "short",
        year: "numeric",
        timeZone: earliestZone,
      }).format(new Date(earliestMs))
    : null;

  return {
    totalPhotos,
    totalEvents: events.length,
    clubs,
    sinceLabel,
  };
}

// First and last initial for multi-word names ("Anders Andersson" -> "AA"), or the first character
// for a single-word name or email-only account.
export function userInitials(user: { readonly name: string; readonly email: string }): string {
  const trimmedName = user.name.trim();
  const hasName = trimmedName.length > 0 && trimmedName !== user.email;

  if (!hasName) {
    const first = Array.from(user.email.trim())[0] ?? "";

    return first.toUpperCase();
  }

  const parts = trimmedName.split(/\s+/);
  const first = Array.from(parts[0] ?? "")[0] ?? "";

  if (parts.length === 1) {
    return first.toUpperCase();
  }

  const last = Array.from(parts[parts.length - 1] ?? "")[0] ?? "";

  return `${first}${last}`.toUpperCase();
}
