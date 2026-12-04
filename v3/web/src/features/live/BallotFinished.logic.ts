import type { Ballot, BallotDetail } from "@/api/ballots.ts";
import { roundState } from "@/lib/rounds.ts";
import { type BallotEntry, isSinglePick } from "./BallotView.logic.ts";

export type BallotReceipt =
  | {
      kind: "single";
      chosen: BallotEntry | null;
    }
  | {
      kind: "multi";
      picked: ReadonlyArray<{ entry: BallotEntry; favorite: boolean }>;
      favoriteEntry: BallotEntry | null;
      voted: number;
      maxVotes: number;
    }
  | {
      kind: "rating";
      topEntries: ReadonlyArray<{ entry: BallotEntry; value: number; favorite: boolean }>;
      favoriteEntry: BallotEntry | null;
      voted: number;
      total: number;
      scale: 5 | 10;
      average: number | null;
    };

export function ballotReceipt(detail: BallotDetail): BallotReceipt {
  const { ballot, entries, votes } = detail;
  const entryById = new Map(entries.map((entry) => [entry.submission_id, entry]));

  if (isSinglePick(ballot.rules)) {
    const firstVote = votes[0];
    const chosen = firstVote ? (entryById.get(firstVote.submission_id) ?? null) : null;

    return { kind: "single", chosen };
  }

  if (ballot.rules.method === "pick") {
    const picked = votes
      .flatMap((vote) => {
        const entry = entryById.get(vote.submission_id);

        return entry ? [{ entry, favorite: vote.favorite }] : [];
      })
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.entry.number - b.entry.number);

    const favoriteEntry = picked.find((item) => item.favorite)?.entry ?? null;

    return {
      kind: "multi",
      picked,
      favoriteEntry,
      voted: picked.length,
      maxVotes: ballot.rules.max_votes,
    };
  }

  const rated = votes
    .flatMap((vote) => {
      const entry = entryById.get(vote.submission_id);

      return entry ? [{ entry, value: vote.value, favorite: vote.favorite }] : [];
    })
    .sort((a, b) => b.value - a.value || Number(b.favorite) - Number(a.favorite) || a.entry.number - b.entry.number);

  const favoriteEntry = rated.find((item) => item.favorite)?.entry ?? null;

  const average =
    rated.length > 0 ? Math.round((rated.reduce((sum, item) => sum + item.value, 0) / rated.length) * 10) / 10 : null;

  return {
    kind: "rating",
    topEntries: rated.slice(0, 4),
    favoriteEntry,
    voted: rated.length,
    total: entries.length,
    scale: ballot.rules.scale,
    average,
  };
}

export function nextOpenBallot(ballots: ReadonlyArray<Ballot>, currentBallotId: string, now: Date): Ballot | null {
  if (ballots.length <= 1) {
    return null;
  }

  const startIndex = ballots.findIndex((ballot) => ballot.id === currentBallotId);
  const offset = startIndex >= 0 ? startIndex + 1 : 0;

  for (let i = 0; i < ballots.length; i += 1) {
    const candidate = ballots[(offset + i) % ballots.length]!;

    if (candidate.id !== currentBallotId && candidate.submitted_at === null && roundState(candidate, now) === "Open") {
      return candidate;
    }
  }

  return null;
}
