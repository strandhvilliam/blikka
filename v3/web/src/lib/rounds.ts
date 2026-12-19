import { type Window, windowState } from "./window.ts";

export type RoundRanking = "none" | "favorite" | "ranked";

export type RoundLike = {
  readonly id: string;
  readonly target: "photo" | "series";
  readonly split_by: "none" | "topic" | "class" | "division";
  readonly voters: "jury" | "participants";
  readonly topic_id: string | null;
  readonly class_id: string | null;
  readonly division_id: string | null;
  readonly source_round_id: string | null;
};

type Named = { readonly id: string; readonly name: string };

export type RoundNames = {
  readonly topics: ReadonlyArray<Named & { readonly position: number }>;
  readonly classes: ReadonlyArray<Named>;
  readonly divisions: ReadonlyArray<Named>;
  readonly rounds?: ReadonlyArray<Pick<RoundLike, "id" | "source_round_id">> | undefined;
};

export type RoundState = "Draft" | "Open" | "Closed";

export function roundState(round: Window, now = new Date()): RoundState {
  if (!round.opens_at) {
    return "Draft";
  }

  return windowState(round, now) === "closed" ? "Closed" : "Open";
}

export function describeShortlist(round: { readonly shortlist_size: number; readonly ranking: RoundRanking }): string {
  if (round.shortlist_size === 1) {
    return "Pick 1";
  }

  if (round.ranking === "ranked") {
    return `Rank ${round.shortlist_size} (1 to ${round.shortlist_size})`;
  }

  if (round.ranking === "favorite") {
    return `Pick ${round.shortlist_size}, mark 1 favorite`;
  }

  return `Pick ${round.shortlist_size}`;
}

export const voterLabels = { jury: "Jury", participants: "Participants" } as const;

export const splitLabels = {
  none: "All together",
  topic: "Per topic",
  class: "Per class",
  division: "Per division",
} as const;

export function roundNumber(
  round: Pick<RoundLike, "id" | "source_round_id">,
  allRounds: ReadonlyArray<Pick<RoundLike, "id" | "source_round_id">> = [],
): number {
  const byId = new Map(allRounds.map((item) => [item.id, item]));
  let depth = 1;
  let current: Pick<RoundLike, "id" | "source_round_id"> | undefined = round;
  const seen = new Set<string>([round.id]);

  while (current?.source_round_id) {
    depth += 1;

    if (seen.has(current.source_round_id)) {
      break;
    }

    seen.add(current.source_round_id);
    current = byId.get(current.source_round_id);
  }

  return depth;
}

export function sliceRefLabel(
  ref: {
    readonly topic_id: string | null;
    readonly class_id: string | null;
    readonly division_id: string | null;
  },
  names: Pick<RoundNames, "topics" | "classes" | "divisions">,
): string | null {
  if (ref.topic_id) {
    const topic = names.topics.find((t) => t.id === ref.topic_id);

    return topic ? `${topic.position}. ${topic.name}` : "Deleted topic";
  }

  if (ref.class_id) {
    return names.classes.find((c) => c.id === ref.class_id)?.name ?? "Deleted class";
  }

  if (ref.division_id) {
    return names.divisions.find((d) => d.id === ref.division_id)?.name ?? "Deleted division";
  }

  return null;
}

export function roundLabel(round: RoundLike, names: RoundNames): string {
  if (round.source_round_id) {
    const num = roundNumber(round, names.rounds);
    const slice = sliceRefLabel(round, names);

    if (slice) {
      return `${slice} · Round ${num}`;
    }

    return round.target === "series" ? `Series · Round ${num}` : `Round ${num}`;
  }

  if (round.voters === "participants") {
    return "Participant vote";
  }

  if (round.target === "series") {
    return "Series jury";
  }

  if (round.split_by === "topic") {
    return "Topic jury";
  }

  return "Jury";
}

export function poolLabel(round: RoundLike, names: RoundNames): string {
  if (round.source_round_id) {
    const slice = sliceRefLabel(round, names);

    return slice ? `Follow-up · ${slice}` : "Follow-up round";
  }

  const parts: Array<string> = [];

  if (round.target === "series") {
    parts.push("Series");
  }

  if (round.split_by !== "none") {
    parts.push(splitLabels[round.split_by]);
  } else if (round.target === "series") {
    parts.push("All participants");
  } else {
    parts.push("All photos");
  }

  return parts.join(" · ");
}

export function ballotRoundNumber(
  ballot: { readonly round_id?: string; readonly source_round_id?: string | null },
  allBallots: ReadonlyArray<{ readonly round_id: string; readonly source_round_id: string | null }> = [],
): number {
  if (!ballot.source_round_id) {
    return 1;
  }

  return roundNumber(
    { id: ballot.round_id ?? "", source_round_id: ballot.source_round_id },
    allBallots.map((item) => ({ id: item.round_id, source_round_id: item.source_round_id })),
  );
}

export function ballotSliceLabel(
  ballot: {
    readonly round_id?: string;
    readonly source_round_id?: string | null;
    readonly topic_name?: string | null;
    readonly topic_position?: number | null;
    readonly class_name?: string | null;
    readonly division_name?: string | null;
  },
  fallback: string,
  opts?: {
    readonly allBallots?:
      | ReadonlyArray<{ readonly round_id: string; readonly source_round_id: string | null }>
      | undefined;
    readonly formatRound?: ((n: number) => string) | undefined;
  },
): string {
  const base = ballot.topic_name
    ? ballot.topic_position
      ? `${ballot.topic_position}. ${ballot.topic_name}`
      : ballot.topic_name
    : ballot.class_name || ballot.division_name || fallback;

  if (!ballot.source_round_id) {
    return base;
  }

  const num = ballotRoundNumber(ballot, opts?.allBallots);
  const suffix = opts?.formatRound ? opts.formatRound(num) : `Round ${num}`;

  return `${base} · ${suffix}`;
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
