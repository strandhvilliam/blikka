import type { Ballot, BallotDetail, BallotVote } from "@/api/ballots.ts";
import type { RoundRanking } from "@/api/rounds.ts";
import { store, stored } from "@/lib/storage.ts";

export type BallotEntry = BallotDetail["entries"][number];

export type BallotPhoto = BallotEntry["photos"][number];

export type BallotFilter =
  | { kind: "all" }
  | { kind: "unvoted" }
  | { kind: "voted" }
  | { kind: "favorite" }
  | { kind: "saved" }
  | { kind: "unstarred" }
  | { kind: "stars"; min: number };

export type BallotTopic = {
  position: number;
  name: string;
};

export const isSinglePick = (ballot: Pick<Ballot, "shortlist_size">) => ballot.shortlist_size === 1;

export const isJuryBallot = (ballot: Pick<Ballot, "voters">) => ballot.voters === "jury";

export const isFavoriteVote = (vote: Pick<BallotVote, "rank"> | undefined, ranking: RoundRanking): boolean =>
  ranking === "favorite" && vote?.rank === 1;

export const padEntry = (n: number) => String(n).padStart(2, "0");

export const coverPhoto = (entry: BallotEntry): BallotPhoto | null => entry.photos[0] ?? null;

export const photoMediaUrl = (photo: BallotPhoto, size: "thumb" | "full"): string | null =>
  size === "thumb" ? (photo.thumb_url ?? photo.view_url) : (photo.view_url ?? photo.thumb_url);

export function contactSheetGrid(count: number) {
  if (count <= 4) {
    return { columns: 2, rows: 2 };
  }

  if (count <= 8) {
    return { columns: 4, rows: 2 };
  }

  if (count <= 12) {
    return { columns: 4, rows: 3 };
  }

  if (count <= 16) {
    return { columns: 4, rows: 4 };
  }

  if (count <= 24) {
    return { columns: 6, rows: 4 };
  }

  const columns = Math.ceil(Math.sqrt(count * 1.35));

  return { columns, rows: Math.ceil(count / columns) };
}

export function entryImageUrl(entry: BallotEntry, size: "thumb" | "full"): string | null {
  for (const photo of entry.photos) {
    const url = photoMediaUrl(photo, size);

    if (url) {
      return url;
    }
  }

  return null;
}

const prefetchedUrls = new Set<string>();

// Warms the browser cache for upcoming photos without mounting extra DOM nodes.
export function prefetchImageUrl(url: string): void {
  if (typeof Image === "undefined" || !url) {
    return;
  }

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

export function prefetchEntry(entry: BallotEntry, isSeries: boolean): void {
  if (isSeries) {
    for (const photo of entry.photos.slice(0, 12)) {
      const url = photoMediaUrl(photo, "thumb");

      if (url) {
        prefetchImageUrl(url);
      }
    }

    return;
  }

  const url = entryImageUrl(entry, "full");

  if (url) {
    prefetchImageUrl(url);
  }
}

export const filterKey = (filter: BallotFilter): string =>
  filter.kind === "stars" ? `stars:${filter.min}` : filter.kind;

export const parseFilterKey = (key: string): BallotFilter => {
  if (key === "unvoted" || key === "voted" || key === "favorite" || key === "saved" || key === "unstarred") {
    return { kind: key };
  }

  if (key.startsWith("stars:")) {
    const min = Number(key.slice(6));

    if (Number.isInteger(min) && min >= 1 && min <= 5) {
      return { kind: "stars", min };
    }
  }

  return { kind: "all" };
};

export function distinctTopics(entries: ReadonlyArray<BallotEntry>): Array<BallotTopic> {
  const byPosition = new Map<number, string>();

  for (const entry of entries) {
    for (const photo of entry.photos) {
      if (!byPosition.has(photo.topic_position)) {
        byPosition.set(photo.topic_position, photo.topic_name);
      }
    }
  }

  return [...byPosition.entries()].sort((a, b) => a[0] - b[0]).map(([position, name]) => ({ position, name }));
}

export function filterEntries(
  entries: ReadonlyArray<BallotEntry>,
  votesById: ReadonlyMap<string, BallotVote>,
  starsById: ReadonlyMap<string, number>,
  savedIds: ReadonlySet<string>,
  filter: BallotFilter,
  topicPosition: number | null,
  ranking: RoundRanking = "none",
): Array<BallotEntry> {
  return entries.filter((entry) => {
    if (topicPosition !== null && !entry.photos.some((photo) => photo.topic_position === topicPosition)) {
      return false;
    }

    const vote = votesById.get(entry.id);

    switch (filter.kind) {
      case "all":
        return true;
      case "unvoted":
        return vote === undefined;
      case "voted":
        return vote !== undefined;
      case "favorite":
        return isFavoriteVote(vote, ranking);
      case "saved":
        return savedIds.has(entry.id);
      case "unstarred":
        return !starsById.has(entry.id);
      case "stars":
        return (starsById.get(entry.id) ?? 0) >= filter.min;
    }
  });
}

export function clampIndex(index: number, length: number): number {
  if (length <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(length - 1, index));
}

export function stepStar(current: number | null, delta: -1 | 1): number | null {
  if (current === null) {
    return delta > 0 ? 1 : null;
  }

  const next = current + delta;

  if (next < 1) {
    return null;
  }

  return Math.min(5, next);
}

export function sortedShortlist(
  entries: ReadonlyArray<BallotEntry>,
  votes: ReadonlyArray<BallotVote>,
  ranking: RoundRanking,
): Array<{ readonly entry: BallotEntry; readonly vote: BallotVote }> {
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));

  const items = votes.flatMap((vote) => {
    const entry = entryById.get(vote.entry_id);

    return entry ? [{ entry, vote }] : [];
  });

  if (ranking === "ranked") {
    return items.sort(
      (a, b) =>
        (a.vote.rank ?? Number.MAX_SAFE_INTEGER) - (b.vote.rank ?? Number.MAX_SAFE_INTEGER) ||
        a.entry.number - b.entry.number,
    );
  }

  if (ranking === "favorite") {
    return items.sort(
      (a, b) => Number(b.vote.rank === 1) - Number(a.vote.rank === 1) || a.entry.number - b.entry.number,
    );
  }

  return items.sort((a, b) => a.entry.number - b.entry.number);
}

export function moveInOrder(ids: ReadonlyArray<string>, entryId: string, delta: -1 | 1): Array<string> | null {
  const index = ids.indexOf(entryId);
  const nextIndex = index + delta;

  if (index < 0 || nextIndex < 0 || nextIndex >= ids.length) {
    return null;
  }

  const next = [...ids];
  const current = next[index]!;

  next[index] = next[nextIndex]!;
  next[nextIndex] = current;

  return next;
}

export function ballotProgress(detail: BallotDetail) {
  const { ballot, entries, votes } = detail;
  const target = Math.min(ballot.shortlist_size, entries.length);
  const voted = votes.length;
  const ratio = target > 0 ? Math.min(1, voted / target) : 0;
  const favoriteVote = ballot.ranking === "favorite" ? (votes.find((vote) => vote.rank === 1) ?? null) : null;
  const favoriteEntry = favoriteVote ? (entries.find((entry) => entry.id === favoriteVote.entry_id) ?? null) : null;
  const needsFavorite = ballot.ranking === "favorite" && target >= 1 && favoriteEntry === null;
  const complete = target > 0 && voted >= target && !needsFavorite;

  return {
    voted,
    target,
    remaining: Math.max(0, target - voted),
    ratio,
    needsFavorite,
    complete,
    canSubmit: complete,
    favoriteEntry,
  };
}

export const shouldUseDeck = (isDesktop: boolean): boolean => !isDesktop;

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

  const valid = new Set(entries.map((entry) => entry.id));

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
