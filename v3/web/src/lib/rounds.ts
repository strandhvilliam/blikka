export type RoundStatus = "draft" | "open" | "closed";

export type RoundTarget = "photo" | "series";

export type RoundScope = "all" | "topic" | "class" | "custom";

export type RoundRanking = "none" | "favorite" | "ranked";

export type RoundState = "Draft" | "Open" | "Closed";

export type RoundStateInput = {
  readonly status: RoundStatus;
  readonly closes_at: string | null;
};

export function roundState(round: RoundStateInput, now = new Date()): RoundState {
  if (round.status === "draft") {
    return "Draft";
  }

  if (round.status === "closed") {
    return "Closed";
  }

  if (round.closes_at && new Date(round.closes_at).getTime() <= now.getTime()) {
    return "Closed";
  }

  return "Open";
}

export function describeShortlist(round: { readonly shortlist_size: number; readonly ranking: RoundRanking }): string {
  if (round.shortlist_size === 1) {
    return "Pick 1";
  }

  if (round.ranking === "ranked") {
    return `Rank top ${round.shortlist_size}`;
  }

  if (round.ranking === "favorite") {
    return `Pick ${round.shortlist_size} + 1 favorite`;
  }

  return `Pick ${round.shortlist_size}`;
}

export const voterLabels = { jury: "Jury", participants: "Participants" } as const;

type Named = { readonly id: string; readonly name: string };

export type ScopeNames = {
  readonly topics: ReadonlyArray<Named & { readonly position: number }>;
  readonly classes: ReadonlyArray<Named>;
  readonly divisions: ReadonlyArray<Named>;
};

export function scopeSummary(
  round: {
    readonly scope: RoundScope;
    readonly target: RoundTarget;
    readonly topic_id: string | null;
    readonly class_id: string | null;
    readonly division_id: string | null;
  },
  names: ScopeNames,
): string {
  const parts: Array<string> = [];

  if (round.scope === "topic") {
    const topic = round.topic_id ? names.topics.find((item) => item.id === round.topic_id) : undefined;
    parts.push(topic ? `${topic.position}. ${topic.name}` : "Topic");
  } else if (round.scope === "class") {
    const entryClass = round.class_id ? names.classes.find((item) => item.id === round.class_id) : undefined;
    parts.push(entryClass ? `${entryClass.name} series` : "Class series");
  } else if (round.scope === "custom") {
    parts.push(round.target === "series" ? "Selected series" : "Selected photos");
  } else {
    parts.push(round.target === "series" ? "All series" : "All photos");
  }

  if (round.division_id) {
    const division = names.divisions.find((item) => item.id === round.division_id);

    if (division) {
      parts.push(division.name);
    }
  }

  return parts.join(" · ");
}

export function tiedForTop<R extends { readonly picks: number; readonly top_picks: number }>(
  results: ReadonlyArray<R>,
): Array<R> {
  const voted = results.filter((result) => result.picks > 0);

  if (voted.length < 2) {
    return [];
  }

  const bestTop = Math.max(...voted.map((result) => result.top_picks));

  if (bestTop > 0) {
    const topMatches = voted.filter((result) => result.top_picks === bestTop);

    return topMatches.length > 1 ? topMatches : [];
  }

  const bestPicks = Math.max(...voted.map((result) => result.picks));
  const pickMatches = voted.filter((result) => result.picks === bestPicks);

  return pickMatches.length > 1 ? pickMatches : [];
}
