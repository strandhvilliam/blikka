type Window = { opens_at: string | null; closes_at: string | null };

type Rules = { method: "pick"; max_votes: number; favorite: boolean } | { method: "rating"; scale: 5 | 10 };

type Pool = {
  topic_id: string | null;
  class_id: string | null;
  division_id: string | null;
  source_round_id: string | null;
};

type Named = { id: string; name: string };

export type RoundState = "Draft" | "Open" | "Closed";

export function roundState(round: Window, now = new Date()): RoundState {
  if (!round.opens_at) {
    return "Draft";
  }

  if (round.closes_at && new Date(round.closes_at) <= now) {
    return "Closed";
  }

  return "Open";
}

export function describeRules(rules: Rules) {
  if (rules.method === "rating") {
    return `Rate 1 to ${rules.scale}`;
  }

  const picks = rules.max_votes === 1 ? "Pick 1" : `Pick up to ${rules.max_votes}`;

  return rules.favorite ? `${picks}, mark a favorite` : picks;
}

export const voterLabels = { jury: "Jury", participants: "Participants" };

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

  const topic = names.topics.find((t) => t.id === round.topic_id);
  const parts = [round.topic_id ? (topic ? `${topic.position}. ${topic.name}` : "A deleted topic") : "All topics"];

  if (round.class_id) {
    parts.push(names.classes.find((c) => c.id === round.class_id)?.name ?? "A deleted class");
  }

  if (round.division_id) {
    parts.push(names.divisions.find((d) => d.id === round.division_id)?.name ?? "A deleted division");
  }

  return parts.join(" · ");
}

export function tiedForFirst<R extends { rank: number; votes: number }>(results: ReadonlyArray<R>) {
  const first = results.filter((result) => result.rank === 1);

  return first.length > 1 && first.some((result) => result.votes > 0) ? first : [];
}
