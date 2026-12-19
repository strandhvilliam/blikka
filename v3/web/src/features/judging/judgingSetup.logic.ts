import type { Class } from "@/api/classes.ts";
import type { RoundBatchItem, RoundRanking } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";

export type SetupChoice = "peer" | "jury";

export type JuryOrderChoice = "favorite" | "ranked";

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

const SCOPE_SUFFIX: Record<"topic" | "class" | "all", string> = {
  topic: " per topic",
  class: " per class",
  all: "",
};

export function describeJuryShortlist(opts: {
  readonly size: number;
  readonly order: JuryOrderChoice;
  readonly target: "photo" | "series";
  readonly scope: "topic" | "class" | "all";
}): string {
  const plural = opts.target === "series" ? "series" : "photos";
  const singular = opts.target === "series" ? "series" : "photo";
  const per = SCOPE_SUFFIX[opts.scope];

  if (opts.size === 1) {
    return `Jurors pick 1 winning ${singular}${per}.`;
  }

  if (opts.order === "ranked") {
    return `Jurors pick ${opts.size} ${plural}${per} ranked from #1 (winner) to #${opts.size}.`;
  }

  return `Jurors pick ${opts.size} ${plural}${per} and mark 1 favorite.`;
}

export function buildPeerRound(opts: {
  readonly topics: ReadonlyArray<Pick<Topic, "id">>;
  readonly perTopic: boolean;
  readonly shortlistSize: 1 | 3;
}): RoundBatchItem {
  return {
    target: "photo",
    split_by: opts.perTopic && opts.topics.length > 1 ? "topic" : "none",
    voters: "participants",
    shortlist_size: opts.shortlistSize,
    ranking: "none",
  };
}

export function normalizeJuryRanking(size: number, order: JuryOrderChoice): RoundRanking {
  return size <= 1 ? "none" : order;
}

export function buildJuryRounds(opts: {
  readonly topics: ReadonlyArray<Pick<Topic, "id">>;
  readonly classes: ReadonlyArray<Pick<Class, "id">>;
  readonly includePhotos: boolean;
  readonly photoSize: number;
  readonly photoOrder: JuryOrderChoice;
  readonly includeSeries: boolean;
  readonly seriesSize: number;
  readonly seriesOrder: JuryOrderChoice;
}): Array<RoundBatchItem> {
  const multiTopic = opts.topics.length > 1;
  const items: Array<RoundBatchItem> = [];

  if (opts.includePhotos) {
    items.push({
      target: "photo",
      split_by: multiTopic ? "topic" : "none",
      voters: "jury",
      shortlist_size: opts.photoSize,
      ranking: normalizeJuryRanking(opts.photoSize, opts.photoOrder),
    });
  }

  if (multiTopic && opts.includeSeries) {
    items.push({
      target: "series",
      split_by: opts.classes.length > 0 ? "class" : "none",
      voters: "jury",
      shortlist_size: opts.seriesSize,
      ranking: normalizeJuryRanking(opts.seriesSize, opts.seriesOrder),
    });
  }

  return items;
}
