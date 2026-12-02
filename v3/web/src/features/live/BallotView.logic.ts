import type { BallotDetail, BallotVote } from "@/api/ballots.ts";
import type { RoundRules } from "@/api/rounds.ts";
import { store, stored } from "@/lib/storage.ts";

export type BallotEntry = BallotDetail["entries"][number];

export type BallotFilter =
  | { kind: "all" }
  | { kind: "unvoted" }
  | { kind: "voted" }
  | { kind: "favorite" }
  | { kind: "saved" }
  | { kind: "score"; value: number };

export type BallotTopic = {
  position: number;
  name: string;
};

export const isSinglePick = (rules: RoundRules) => rules.method === "pick" && rules.max_votes === 1;

export const padEntry = (n: number) => String(n).padStart(2, "0");

// mock: seeded Picsum photo stands in for uploaded files until submissions carry an image key.
export const entryPhotoUrl = (submissionId: string, size: "thumb" | "full") =>
  size === "thumb"
    ? `https://picsum.photos/seed/${submissionId}/800/600`
    : `https://picsum.photos/seed/${submissionId}/1400/1050`;

const prefetchedUrls = new Set<string>();

// Warms the browser cache for upcoming photos without mounting extra DOM nodes.
export function prefetchEntryPhoto(submissionId: string, size: "thumb" | "full" = "full"): void {
  if (typeof Image === "undefined") {
    return;
  }

  const url = entryPhotoUrl(submissionId, size);

  if (prefetchedUrls.has(url)) {
    return;
  }

  if (prefetchedUrls.size >= 400) {
    prefetchedUrls.clear();
  }

  prefetchedUrls.add(url);
  const preloader = new Image();

  preloader.decoding = "async";
  preloader.src = url;
}

export const filterKey = (filter: BallotFilter): string =>
  filter.kind === "score" ? `score:${filter.value}` : filter.kind;

export const parseFilterKey = (key: string): BallotFilter => {
  if (key === "unvoted" || key === "voted" || key === "favorite" || key === "saved") {
    return { kind: key };
  }

  if (key.startsWith("score:")) {
    const value = Number(key.slice(6));

    if (Number.isInteger(value) && value >= 1 && value <= 10) {
      return { kind: "score", value };
    }
  }

  return { kind: "all" };
};

export function distinctTopics(entries: ReadonlyArray<BallotEntry>): Array<BallotTopic> {
  const byPosition = new Map<number, string>();

  for (const entry of entries) {
    if (!byPosition.has(entry.topic_position)) {
      byPosition.set(entry.topic_position, entry.topic_name);
    }
  }

  return [...byPosition.entries()].sort((a, b) => a[0] - b[0]).map(([position, name]) => ({ position, name }));
}

export function filterEntries(
  entries: ReadonlyArray<BallotEntry>,
  votesById: ReadonlyMap<string, BallotVote>,
  savedIds: ReadonlySet<string>,
  filter: BallotFilter,
  topicPosition: number | null,
): Array<BallotEntry> {
  return entries.filter((entry) => {
    if (topicPosition !== null && entry.topic_position !== topicPosition) {
      return false;
    }

    const vote = votesById.get(entry.submission_id);

    switch (filter.kind) {
      case "all":
        return true;
      case "unvoted":
        return vote === undefined;
      case "voted":
        return vote !== undefined;
      case "favorite":
        return vote?.favorite === true;
      case "saved":
        return savedIds.has(entry.submission_id);
      case "score":
        return vote?.value === filter.value;
    }
  });
}

export function clampIndex(index: number, length: number): number {
  if (length <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(length - 1, index));
}

export function stepScore(current: number | null, delta: -1 | 1, scale: 5 | 10): number | null {
  if (current === null) {
    return delta > 0 ? 1 : null;
  }

  const next = current + delta;

  if (next < 1) {
    return null;
  }

  return Math.min(scale, next);
}

export function ballotProgress(detail: BallotDetail) {
  const { ballot, entries, votes } = detail;
  const target = ballot.rules.method === "rating" ? entries.length : Math.min(ballot.rules.max_votes, entries.length);
  const voted = votes.length;
  const ratio = target > 0 ? Math.min(1, voted / target) : 0;
  const favoriteVote = votes.find((vote) => vote.favorite) ?? null;

  const favoriteEntry = favoriteVote
    ? (entries.find((entry) => entry.submission_id === favoriteVote.submission_id) ?? null)
    : null;

  return {
    voted,
    target,
    remaining: Math.max(0, target - voted),
    ratio,
    complete: target > 0 && voted >= target,
    favoriteEntry,
  };
}

export const shouldUseDeck = (rules: RoundRules, isDesktop: boolean): boolean => !isDesktop || isSinglePick(rules);

export function progressSegments(completed: number, total: number, maxSegments = 24) {
  if (total <= 0) {
    return { count: 0, filled: 0 };
  }

  const clamped = Math.max(0, Math.min(total, completed));

  if (total <= maxSegments) {
    return { count: total, filled: clamped };
  }

  const filled = clamped === 0 ? 0 : Math.min(maxSegments, Math.max(1, Math.round((clamped / total) * maxSegments)));

  return { count: maxSegments, filled };
}

export type WheelPagerState = {
  locked: boolean;
  accum: number;
  minAbsSinceLock: number;
  lastDir: number;
  lastTime: number;
  lastTriggerTime: number;
};

export const initialWheelPagerState = (): WheelPagerState => ({
  locked: false,
  accum: 0,
  minAbsSinceLock: Number.POSITIVE_INFINITY,
  lastDir: 0,
  lastTime: 0,
  lastTriggerTime: 0,
});

// Turns a continuous trackpad/wheel stream (including macOS inertial decay) into at most one step per gesture.
export function stepWheelPager(state: WheelPagerState, delta: number, now: number): -1 | 0 | 1 {
  const abs = Math.abs(delta);
  const dir = Math.sign(delta);

  if (abs === 0) {
    return 0;
  }

  if (state.lastTime > 0 && now - state.lastTime > 140) {
    state.locked = false;
    state.accum = 0;
  }

  if (state.locked) {
    const reversed = dir !== 0 && dir !== state.lastDir && abs >= 10;
    const newFlick = state.minAbsSinceLock <= 3 && abs >= 24 && now - state.lastTriggerTime > 380;

    state.lastTime = now;

    if (!reversed && !newFlick) {
      if (abs < state.minAbsSinceLock) {
        state.minAbsSinceLock = abs;
      }

      return 0;
    }

    state.locked = false;
    state.accum = 0;
  }

  state.lastTime = now;
  state.accum += delta;

  if (Math.abs(state.accum) < 28) {
    return 0;
  }

  const step = state.accum > 0 ? 1 : -1;

  state.locked = true;
  state.accum = 0;
  state.minAbsSinceLock = abs;
  state.lastDir = step;
  state.lastTriggerTime = now;

  return step;
}

const savedStorageKey = (ballotId: string) => `blikka:ballot-saved:${ballotId}`;

export const readSavedRaw = (ballotId: string): string => stored("local", savedStorageKey(ballotId)) ?? "";

export function parseSavedIds(raw: string, entries: ReadonlyArray<BallotEntry>): Set<string> {
  if (!raw) {
    return new Set();
  }

  const valid = new Set(entries.map((entry) => entry.submission_id));

  const ids = raw
    .split(",")
    .map((item) => item.trim())
    .filter((id) => valid.has(id));

  return new Set(ids);
}

export function writeSavedIds(ballotId: string, ids: ReadonlySet<string>): void {
  const list = [...ids];

  store("local", savedStorageKey(ballotId), list.length > 0 ? list.join(",") : null);
}
