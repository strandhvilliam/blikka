import type { Ballot, BallotDetail } from "@/api/ballots.ts";
import type { RoundRanking } from "@/api/rounds.ts";
import { roundState } from "@/lib/rounds.ts";
import { type BallotEntry, isSinglePick, sortedShortlist } from "./BallotView.logic.ts";

export type BallotReceipt =
  | {
      kind: "single";
      chosen: BallotEntry | null;
    }
  | {
      kind: "multi";
      ranking: RoundRanking;
      picked: ReadonlyArray<{ entry: BallotEntry; rank: number | null }>;
      topEntry: BallotEntry | null;
      voted: number;
      target: number;
    };

export function ballotReceipt(detail: BallotDetail): BallotReceipt {
  const { ballot, entries, votes } = detail;
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));

  if (isSinglePick(ballot)) {
    const firstVote = votes[0];
    const chosen = firstVote ? (entryById.get(firstVote.entry_id) ?? null) : null;

    return { kind: "single", chosen };
  }

  const picked = sortedShortlist(entries, votes, ballot.ranking).map(({ entry, vote }) => ({
    entry,
    rank: vote.rank,
  }));

  const topEntry = ballot.ranking === "none" ? null : (picked.find((item) => item.rank === 1)?.entry ?? null);

  return {
    kind: "multi",
    ranking: ballot.ranking,
    picked,
    topEntry,
    voted: picked.length,
    target: Math.min(ballot.shortlist_size, entries.length),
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

    if (
      candidate.id !== currentBallotId &&
      candidate.submitted_at === null &&
      candidate.ineligible_reason === null &&
      roundState(candidate, now) === "Open"
    ) {
      return candidate;
    }
  }

  return null;
}
