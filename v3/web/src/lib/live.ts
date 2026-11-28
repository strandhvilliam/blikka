import { type QueryKey, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { competitionStatus } from "./competitionStatus.ts";
import { roundState } from "./rounds.ts";

type Window = { opens_at: string | null; closes_at: string | null };

const LIVE = 30_000;

// A query's refetchInterval: every 30 seconds while the event takes submissions, or the round takes votes.
export const whileLive = (competition: Window & { published_at: string | null }) =>
  competitionStatus(competition) === "Live" && LIVE;

export const whileOpen = (round: Window | undefined) => round !== undefined && roundState(round) === "Open" && LIVE;

export const whileAnyOpen = (rounds: ReadonlyArray<Window> | undefined) =>
  rounds !== undefined && rounds.some((round) => roundState(round) === "Open") && LIVE;

// setTimeout fires at once for a wait longer than this.
const longestTimeout = 2 ** 31 - 1;

// Refetches the queries under a key when a moment the Api acts on arrives, such as a topic opening or closing.
export function useRefetchAt(at: string, queryKey: QueryKey) {
  const queryClient = useQueryClient();
  const refetch = useEffectEvent(() => void queryClient.invalidateQueries({ queryKey }));

  useEffect(() => {
    const wait = new Date(at).getTime() - Date.now();

    if (wait > longestTimeout) {
      return;
    }

    const timer = setTimeout(refetch, Math.max(0, wait));

    return () => clearTimeout(timer);
  }, [at]);
}
