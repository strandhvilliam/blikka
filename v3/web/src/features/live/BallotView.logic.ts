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

// mock: seeded Picsum photo stands in for uploaded files until submissions carry an image key.
export const entryPhotoUrl = (submissionId: string, size: "thumb" | "full") =>
  size === "thumb"
    ? `https://picsum.photos/seed/${submissionId}/800/600`
    : `https://picsum.photos/seed/${submissionId}/1400/1050`;

const CONTACT_SHEET_PALETTES: ReadonlyArray<[string, string, string]> = [
  ["#2c241d", "#b97b45", "#f3d7b3"],
  ["#1a2433", "#4c6c8a", "#c8d9e8"],
  ["#232322", "#6e6c66", "#dedbd2"],
  ["#1d2a23", "#4e705c", "#c3d8c9"],
  ["#2e1f27", "#875368", "#e2bfd0"],
  ["#24221d", "#7d7254", "#e3dac1"],
  ["#1c262b", "#456b78", "#b9d5dc"],
  ["#2d2219", "#9e5e3b", "#ecc4a4"],
];

const contactSheetCache = new Map<string, string>();

const hashSeed = (input: string): number => {
  let hash = 2166136261;

  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
};

const escapeXml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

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

// mock: single pre-rendered contact sheet image stands in until server-side contact sheet generation is built.
export function mockContactSheetUrl(entry: BallotEntry, size: "thumb" | "full"): string {
  const cacheKey = `${size}:${entry.id}:${entry.number}:${entry.photos.map((p) => p.submission_id).join(",")}`;
  const cached = contactSheetCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  const isThumb = size === "thumb";
  const width = isThumb ? 640 : 1600;
  const height = isThumb ? 480 : 1200;
  const { columns, rows } = contactSheetGrid(entry.photos.length);
  const marginX = isThumb ? 24 : 56;
  const headerHeight = isThumb ? 30 : 76;
  const footerHeight = isThumb ? 22 : 52;
  const gapX = isThumb ? 10 : 22;
  const gapY = isThumb ? 10 : 28;
  const labelHeight = isThumb ? 0 : 24;
  const gridWidth = width - marginX * 2;
  const gridHeight = height - headerHeight - footerHeight;
  const cellW = (gridWidth - gapX * (columns - 1)) / columns;
  const cellH = (gridHeight - gapY * (rows - 1)) / rows;
  const imgH = Math.max(12, cellH - labelHeight);

  const defs: Array<string> = [];
  const frames: Array<string> = [];

  for (let index = 0; index < columns * rows; index += 1) {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = marginX + col * (cellW + gapX);
    const y = headerHeight + row * (cellH + gapY);
    const photo = entry.photos[index];

    if (!photo) {
      frames.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cellW.toFixed(1)}" height="${imgH.toFixed(1)}" rx="${isThumb ? 3 : 5}" fill="#1b1b18" stroke="#ffffff" stroke-opacity="0.06"/>`,
      );
      continue;
    }

    const seed = hashSeed(`${entry.id}:${photo.submission_id}`);
    const palette = CONTACT_SHEET_PALETTES[seed % CONTACT_SHEET_PALETTES.length]!;
    const gradId = `g${index}`;
    const clipId = `c${index}`;
    const horizon = y + imgH * (0.48 + ((seed >>> 4) % 28) / 100);
    const sunX = x + cellW * (0.2 + ((seed >>> 10) % 60) / 100);
    const sunY = y + imgH * (0.22 + ((seed >>> 16) % 34) / 100);
    const sunR = Math.min(cellW, imgH) * (0.1 + ((seed >>> 20) % 10) / 100);
    const hillPeakX = x + cellW * (0.25 + ((seed >>> 24) % 50) / 100);
    const hillPeakY = horizon - imgH * (0.12 + ((seed >>> 8) % 18) / 100);

    defs.push(
      `<linearGradient id="${gradId}" x1="0" y1="0" x2="0.8" y2="1">` +
        `<stop offset="0%" stop-color="${palette[0]}"/>` +
        `<stop offset="60%" stop-color="${palette[1]}"/>` +
        `<stop offset="100%" stop-color="${palette[2]}" stop-opacity="0.85"/>` +
        `</linearGradient>` +
        `<clipPath id="${clipId}"><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cellW.toFixed(1)}" height="${imgH.toFixed(1)}" rx="${isThumb ? 3 : 5}"/></clipPath>`,
    );

    const frameParts = [
      `<g clip-path="url(#${clipId})">`,
      `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cellW.toFixed(1)}" height="${imgH.toFixed(1)}" fill="url(#${gradId})"/>`,
      `<circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="${sunR.toFixed(1)}" fill="${palette[2]}" fill-opacity="0.48"/>`,
      `<path d="M ${x.toFixed(1)} ${(y + imgH).toFixed(1)} L ${x.toFixed(1)} ${horizon.toFixed(1)} L ${hillPeakX.toFixed(1)} ${hillPeakY.toFixed(1)} L ${(x + cellW).toFixed(1)} ${(horizon + imgH * 0.08).toFixed(1)} L ${(x + cellW).toFixed(1)} ${(y + imgH).toFixed(1)} Z" fill="${palette[0]}" fill-opacity="0.72"/>`,
      `</g>`,
      `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cellW.toFixed(1)}" height="${imgH.toFixed(1)}" rx="${isThumb ? 3 : 5}" fill="none" stroke="#ffffff" stroke-opacity="0.14"/>`,
    ];

    if (!isThumb) {
      const topic = photo.topic_name.length > 18 ? `${photo.topic_name.slice(0, 17)}…` : photo.topic_name;

      frameParts.push(
        `<text x="${x.toFixed(1)}" y="${(y + imgH + 17).toFixed(1)}" fill="#f3f0e8" fill-opacity="0.45" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11">${padEntry(photo.topic_position)}</text>`,
        `<text x="${(x + 22).toFixed(1)}" y="${(y + imgH + 17).toFixed(1)}" fill="#f3f0e8" fill-opacity="0.78" font-family="ui-sans-serif,system-ui,sans-serif" font-size="11">${escapeXml(topic)}</text>`,
      );
    }

    frames.push(frameParts.join(""));
  }

  const sprocketCount = isThumb ? 14 : 24;
  const sprocketStep = (width - marginX * 2) / sprocketCount;
  const sprockets: Array<string> = [];

  for (let i = 0; i < sprocketCount; i += 1) {
    const sx = marginX + i * sprocketStep + sprocketStep * 0.25;
    const sw = sprocketStep * 0.48;
    const sh = isThumb ? 5 : 10;

    sprockets.push(
      `<rect x="${sx.toFixed(1)}" y="${isThumb ? 7 : 14}" width="${sw.toFixed(1)}" height="${sh}" rx="2" fill="#090908" stroke="#ffffff" stroke-opacity="0.08"/>`,
      `<rect x="${sx.toFixed(1)}" y="${(height - (isThumb ? 12 : 24)).toFixed(1)}" width="${sw.toFixed(1)}" height="${sh}" rx="2" fill="#090908" stroke="#ffffff" stroke-opacity="0.08"/>`,
    );
  }

  const headerText = isThumb
    ? ""
    : `<text x="${marginX}" y="52" fill="#f3f0e8" fill-opacity="0.65" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13" letter-spacing="1.6">BLIKKA CONTACT SHEET · #${padEntry(entry.number)}</text>` +
      `<text x="${width - marginX}" y="52" text-anchor="end" fill="#f3f0e8" fill-opacity="0.45" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12" letter-spacing="1.2">${entry.photos.length} ${entry.photos.length === 1 ? "FRAME" : "FRAMES"}</text>`;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<defs>${defs.join("")}</defs>` +
    `<rect width="${width}" height="${height}" fill="#141412"/>` +
    sprockets.join("") +
    headerText +
    frames.join("") +
    `</svg>`;

  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  if (contactSheetCache.size >= 400) {
    contactSheetCache.clear();
  }

  contactSheetCache.set(cacheKey, url);

  return url;
}

export function entryImageUrl(entry: BallotEntry, isSeries: boolean, size: "thumb" | "full"): string {
  if (isSeries) {
    return mockContactSheetUrl(entry, size);
  }

  const photo = coverPhoto(entry);

  return photo ? entryPhotoUrl(photo.submission_id, size) : mockContactSheetUrl(entry, size);
}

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

export function prefetchEntry(entry: BallotEntry, isSeries: boolean): void {
  if (isSeries) {
    return;
  }

  const photo = coverPhoto(entry);

  if (photo) {
    prefetchEntryPhoto(photo.submission_id, "full");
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
