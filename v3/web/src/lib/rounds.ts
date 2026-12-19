import { type Window, windowState } from "./window.ts";

type Rules =
  | { method: "pick"; max_votes: number; favorite: boolean }
  | { method: "rating"; scale: 5 | 10; favorite: boolean };

type Pool = {
  target?: "photo" | "series";
  split_by?: "none" | "topic" | "class" | "division";
  topic_id: string | null;
  class_id: string | null;
  division_id: string | null;
  source_round_id: string | null;
};

type Named = { id: string; name: string };

export type RoundState = "Draft" | "Open" | "Closed";

// A round opens by hand or on schedule: without an opening in the past it's a draft, whatever closing it has been given.
export function roundState(round: Window, now = new Date()): RoundState {
  if (!round.opens_at) {
    return "Draft";
  }

  return windowState(round, now) === "closed" ? "Closed" : "Open";
}

export function describeRules(rules: Rules) {
  const base =
    rules.method === "rating"
      ? `Rate 1 to ${rules.scale}`
      : rules.max_votes === 1
        ? "Pick 1"
        : `Pick up to ${rules.max_votes}`;

  return rules.favorite ? `${base}, mark a favorite` : base;
}

export const voterLabels = { jury: "Jury", participants: "Participants" };

export const splitLabels = {
  none: "All together",
  topic: "Per topic",
  class: "Per class",
  division: "Per division",
};

export function poolLabel(
  round: Pool,
  names: {
    topics: ReadonlyArray<Named & { position: number }>;
    classes: ReadonlyArray<Named>;
    divisions: ReadonlyArray<Named>;
    rounds: ReadonlyArray<Named>;
  },
) {
  if (round.source_round_id) {
    const source = names.rounds.find((r) => r.id === round.source_round_id);

    return source ? `From ${source.name}` : "From an earlier round";
  }

  const parts: Array<string> = [];

  if (round.target === "series") {
    parts.push("Series");
  }

  if (round.split_by && round.split_by !== "none") {
    parts.push(splitLabels[round.split_by]);
  } else if (round.target !== "series") {
    const topic = names.topics.find((t) => t.id === round.topic_id);

    parts.push(round.topic_id ? (topic ? `${topic.position}. ${topic.name}` : "A deleted topic") : "All topics");
  }

  if (round.class_id) {
    parts.push(names.classes.find((c) => c.id === round.class_id)?.name ?? "A deleted class");
  } else if (round.target === "series" && (!round.split_by || round.split_by === "none") && !round.division_id) {
    parts.push("All participants");
  }

  if (round.division_id) {
    parts.push(names.divisions.find((d) => d.id === round.division_id)?.name ?? "A deleted division");
  }

  return parts.join(" · ");
}

export function ballotSliceLabel(ballot: {
  round_name: string;
  topic_name?: string | null;
  topic_position?: number | null;
  class_name?: string | null;
  division_name?: string | null;
}): string {
  if (ballot.topic_name) {
    return ballot.topic_position ? `${ballot.topic_position}. ${ballot.topic_name}` : ballot.topic_name;
  }

  if (ballot.class_name) {
    return ballot.class_name;
  }

  if (ballot.division_name) {
    return ballot.division_name;
  }

  return ballot.round_name;
}

export function tiedForFirst<R extends { rank: number; votes: number }>(results: ReadonlyArray<R>) {
  const first = results.filter((result) => result.rank === 1);

  return first.length > 1 && first.some((result) => result.votes > 0) ? first : [];
}
