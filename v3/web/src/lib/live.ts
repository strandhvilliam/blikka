import type * as Duration from "effect/Duration";
import { competitionStatus } from "./competitionStatus.ts";
import { type RoundStateInput, roundState } from "./rounds.ts";

type Window = { opens_at: string | null; closes_at: string | null };

const LIVE: Duration.Input = "30 seconds";

// A query's refetchInterval: every 30 seconds while the event takes submissions, or the round takes votes.
export const whileLive = (competition: Window & { published_at: string | null }): Duration.Input | undefined =>
  competitionStatus(competition) === "Live" ? LIVE : undefined;

export const whileOpen = (round: RoundStateInput | undefined): Duration.Input | undefined =>
  round !== undefined && roundState(round) === "Open" ? LIVE : undefined;

export const whileAnyOpen = (rounds: ReadonlyArray<RoundStateInput> | undefined): Duration.Input | undefined =>
  rounds !== undefined && rounds.some((round) => roundState(round) === "Open") ? LIVE : undefined;
