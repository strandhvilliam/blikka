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
    if (ballot.submitted_at || roundState(ballot, now) !== "Open") {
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
