import { type Window, windowState } from "./window.ts";

export type CompetitionStatus = "Live" | "Upcoming" | "Draft" | "Ended";

type Published = Window & { published_at: string | null };

const statuses = { "not-open": "Upcoming", open: "Live", closed: "Ended" } as const;

export function competitionStatus(competition: Published, now = new Date()): CompetitionStatus {
  return competition.published_at ? statuses[windowState(competition, now)] : "Draft";
}

// Once submissions have opened, the event's topics, classes and divisions are fixed.
export const hasOpened = (competition: { opens_at: string | null }, now = new Date()) =>
  competition.opens_at !== null && new Date(competition.opens_at) <= now;

const order: Record<CompetitionStatus, number> = { Live: 0, Upcoming: 1, Draft: 2, Ended: 3 };

export function byStatus<C extends Published>(competitions: C[], now = new Date()): C[] {
  return competitions.toSorted(
    (a, b) =>
      order[competitionStatus(a, now)] - order[competitionStatus(b, now)] ||
      (b.closes_at ?? "").localeCompare(a.closes_at ?? ""),
  );
}
