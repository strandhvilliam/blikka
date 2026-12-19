import type { Class } from "@/api/classes.ts";
import type { RoundBatchItem, RoundRules } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";

export type SetupChoice = "peer" | "jury";

export type JuryMethodChoice = "shortlist" | "stars5" | "stars10";

export function defaultJudgingChoice(opts: {
  readonly topics: ReadonlyArray<Pick<Topic, "id">>;
  readonly classes: ReadonlyArray<Pick<Class, "id">>;
}): SetupChoice {
  return opts.topics.length <= 1 && opts.classes.length === 0 ? "peer" : "jury";
}

export function totalSubmissions(topics: ReadonlyArray<Pick<Topic, "submissions">>): number {
  let total = 0;

  for (const topic of topics) {
    total += topic.submissions;
  }

  return total;
}

export function juryRulesFor(method: JuryMethodChoice): RoundRules {
  if (method === "stars5") {
    return { method: "rating", scale: 5, favorite: true };
  }

  if (method === "stars10") {
    return { method: "rating", scale: 10, favorite: true };
  }

  return { method: "pick", max_votes: 10, favorite: true };
}

const SCOPE_SUFFIX: Record<"topic" | "class" | "all", string> = {
  topic: " per topic",
  class: " per class",
  all: "",
};

export function describeJuryMethod(opts: {
  readonly method: JuryMethodChoice;
  readonly target: "photo" | "series";
  readonly scope: "topic" | "class" | "all";
}): string {
  const plural = opts.target === "series" ? "series" : "photos";
  const singular = opts.target === "series" ? "series" : "photo";
  const per = SCOPE_SUFFIX[opts.scope];

  if (opts.method === "stars5") {
    return `Jurors rate each ${singular} 1 to 5 stars and can mark 1 favorite${per}. Highest average score wins.`;
  }

  if (opts.method === "stars10") {
    return `Jurors rate each ${singular} 1 to 10 and can mark 1 favorite${per}. Highest average score wins.`;
  }

  return `Jurors pick up to 10 ${plural}${per} and can mark 1 favorite. Favorites rank first, then total picks.`;
}

export function buildPeerRound(opts: {
  readonly topics: ReadonlyArray<Pick<Topic, "id">>;
  readonly perTopic: boolean;
  readonly maxVotes: 1 | 3;
}): RoundBatchItem {
  return {
    name: "Participant vote",
    target: "photo",
    split_by: opts.perTopic && opts.topics.length > 1 ? "topic" : "none",
    voters: "participants",
    rules: { method: "pick", max_votes: opts.maxVotes, favorite: false },
  };
}

export function buildJuryRounds(opts: {
  readonly topics: ReadonlyArray<Pick<Topic, "id">>;
  readonly classes: ReadonlyArray<Pick<Class, "id">>;
  readonly includePhotos: boolean;
  readonly photoMethod: JuryMethodChoice;
  readonly includeSeries: boolean;
  readonly seriesMethod: JuryMethodChoice;
}): Array<RoundBatchItem> {
  const multiTopic = opts.topics.length > 1;
  const items: Array<RoundBatchItem> = [];

  if (opts.includePhotos) {
    items.push({
      name: multiTopic ? "Topic jury" : "Jury",
      target: "photo",
      split_by: multiTopic ? "topic" : "none",
      voters: "jury",
      rules: juryRulesFor(opts.photoMethod),
    });
  }

  if (multiTopic && opts.includeSeries) {
    items.push({
      name: "Series jury",
      target: "series",
      split_by: opts.classes.length > 0 ? "class" : "none",
      voters: "jury",
      rules: juryRulesFor(opts.seriesMethod),
    });
  }

  return items;
}
